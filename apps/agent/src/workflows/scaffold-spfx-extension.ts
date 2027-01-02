import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { isValidProjectId, projectFolderUrl } from "../projects";
import { normalizeSourceDirectory } from "../sources";

export type ScaffoldParams = {
  projectId: string;
  sourcePrefix: string;
};

function requiredSourcePrefix(value: string): string {
  try {
    const prefix = normalizeSourceDirectory(value);
    if (!prefix) throw new Error("Source prefix is required");
    return prefix;
  } catch (error) {
    throw new NonRetryableError(error instanceof Error ? error.message : "Invalid source prefix");
  }
}

export class ScaffoldSPFxExtensionWorkflow extends WorkflowEntrypoint<Env, ScaffoldParams> {
  async run(event: WorkflowEvent<ScaffoldParams>, step: WorkflowStep) {
    const { projectId } = event.payload;
    if (!isValidProjectId(projectId)) throw new NonRetryableError(`Invalid project ID: ${projectId}`);
    const sourcePrefix = requiredSourcePrefix(event.payload.sourcePrefix);
    const prefix = `projects/sharepoint/spfx/extensions${projectId}`;
    const destinationPrefix = `${prefix}/`;

    // 1. Create the folder marker so its browse URL exists while files are copied
    await step.do("create project folder", async () => {
      await this.env.R2.put(destinationPrefix, new Uint8Array(), {
        httpMetadata: { contentType: "application/x-directory" },
        customMetadata: { directory: "true" },
      });
    });

    // 2. Copy the confirmed R2 starter files into the project prefix
    const manifest = await step.do(
      "copy starter files to R2",
      { retries: { limit: 3, delay: "10 seconds", backoff: "linear" }, timeout: "10 minutes" },
      async () => {
        const written: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await this.env.R2.list({ prefix: sourcePrefix, cursor, limit: 1000 });
          for (const object of page.objects) {
            if (object.key.endsWith("/")) continue;
            const relativePath = object.key.slice(sourcePrefix.length);
            if (!relativePath) continue;
            const source = await this.env.R2.get(object.key);
            if (!source) throw new Error(`Source file missing: ${object.key}`);
            const contents = await source.arrayBuffer();
            await this.env.R2.put(`${destinationPrefix}${relativePath}`, contents, {
              httpMetadata: source.httpMetadata,
              customMetadata: source.customMetadata,
            });
            written.push(relativePath);
          }
          cursor = page.truncated ? page.cursor : undefined;
        } while (cursor);

        if (written.length === 0) throw new NonRetryableError(`No files found in ${sourcePrefix}`);
        const manifestKey = `${destinationPrefix}manifest.json`;
        await this.env.R2.put(
          manifestKey,
          JSON.stringify({
            projectId,
            sourcePrefix,
            destinationPrefix,
            files: written,
            createdAt: new Date().toISOString(),
          }),
        );
        return { fileCount: written.length, manifestKey };
      },
    );

    // 3. Record the project in D1
    await step.do("record project in D1", async () => {
      await this.env.D1.prepare(
        `INSERT INTO projects (id, source_prefix, r2_prefix, file_count, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           source_prefix = excluded.source_prefix,
           r2_prefix = excluded.r2_prefix, file_count = excluded.file_count`,
      )
        .bind(projectId, sourcePrefix, destinationPrefix, manifest.fileCount, new Date().toISOString())
        .run();
    });

    return { projectId, prefix, url: projectFolderUrl(projectId), ...manifest };
  }
}
