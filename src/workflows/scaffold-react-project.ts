import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { gunzipSync } from "fflate"; // pure-JS gunzip, works in Workers
import { isValidProjectId, projectFolderUrl } from "../projects";

export type ScaffoldParams = {
  projectId: string;   // e.g. "acme-site" — also the R2 prefix
  repo: string;        // "owner/name"
  ref?: string;        // branch, tag or commit; defaults to "main"
  starterPath?: string; // optional subdirectory inside the repo to copy
};

type TarEntry = { path: string; data: Uint8Array };

function parseTar(buf: Uint8Array): TarEntry[] {
  const dec = new TextDecoder();
  const out: TarEntry[] = [];
  let off = 0;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break; // end-of-archive
    const name = dec.decode(h.subarray(0, 100)).replace(/\0.*$/, "");
    const prefix = dec.decode(h.subarray(345, 500)).replace(/\0.*$/, "");
    const size = parseInt(dec.decode(h.subarray(124, 136)).replace(/\0.*$/, "").trim() || "0", 8);
    const type = String.fromCharCode(h[156]);
    const path = prefix ? `${prefix}/${name}` : name;
    off += 512;
    if (type === "0" || type === "\0") out.push({ path, data: buf.subarray(off, off + size) });
    off += Math.ceil(size / 512) * 512;
  }
  return out;
}

export class ScaffoldReactProjectWorkflow extends WorkflowEntrypoint<Env, ScaffoldParams> {
  async run(event: WorkflowEvent<ScaffoldParams>, step: WorkflowStep) {
    const { projectId, repo, ref = "main", starterPath } = event.payload;
    if (!isValidProjectId(projectId)) throw new NonRetryableError(`Invalid project ID: ${projectId}`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new NonRetryableError(`Invalid repo: ${repo}`);
    const prefix = `projects/${projectId}`;

    // 1. Create the folder marker so its browse URL exists while files are copied
    await step.do("create project folder", async () => {
      await this.env.R2.put(`${prefix}/`, new Uint8Array(), {
        httpMetadata: { contentType: "application/x-directory" },
        customMetadata: { directory: "true" },
      });
    });

    // 2. Download the starter archive into R2 — keeps the step result tiny
    const archive = await step.do(
      "download starter archive",
      { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "5 minutes" },
      async () => {
        const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/${encodeURIComponent(ref)}`);
        if (res.status === 404) throw new NonRetryableError(`Starter not found: ${repo}@${ref}`);
        if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
        const key = `${prefix}/.starter.tar.gz`;
        await this.env.R2.put(key, res.body, { httpMetadata: { contentType: "application/gzip" } });
        return { key };
      },
    );

    // 3. Extract every file into R2 and write a manifest
    const manifest = await step.do(
      "extract files to R2",
      { retries: { limit: 3, delay: "10 seconds", backoff: "linear" }, timeout: "10 minutes" },
      async () => {
        const obj = await this.env.R2.get(archive.key);
        if (!obj) throw new Error("Starter archive missing from R2");
        const entries = parseTar(gunzipSync(new Uint8Array(await obj.arrayBuffer())));
        const root = entries[0]?.path.split("/")[0] ?? ""; // GitHub wraps in "repo-ref/"
        const written: string[] = [];
        for (const f of entries) {
          let path = f.path.slice(root.length + 1);
          if (starterPath) {
            if (!path.startsWith(`${starterPath}/`)) continue;
            path = path.slice(starterPath.length + 1);
          }
          if (!path) continue;
          await this.env.R2.put(`${prefix}/${path}`, f.data);
          written.push(path);
        }
        if (written.length === 0) throw new NonRetryableError("No files matched starterPath");
        const manifestKey = `${prefix}/manifest.json`;
        await this.env.R2.put(
          manifestKey,
          JSON.stringify({ projectId, repo, ref, files: written, createdAt: new Date().toISOString() }),
        );
        return { fileCount: written.length, manifestKey };
      },
    );

    // 4. Drop the archive
    await step.do("remove starter archive", async () => {
      await this.env.R2.delete(archive.key);
    });

    // 5. Record the project in D1
    await step.do("record project in D1", async () => {
      await this.env.D1.prepare(
        `INSERT INTO projects (id, repo, ref, r2_prefix, file_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           repo = excluded.repo, ref = excluded.ref,
           r2_prefix = excluded.r2_prefix, file_count = excluded.file_count`,
      )
        .bind(projectId, repo, ref, prefix, manifest.fileCount, new Date().toISOString())
        .run();
    });

    return { projectId, prefix, url: projectFolderUrl(projectId), ...manifest };
  }
}
