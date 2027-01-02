import { describe, expect, it, vi } from "vitest";
import { createPage, getPage, updatePage } from "../src/pages";
import type { Env, PageRecord } from "../src/types";

const email = "user@example.com";
const pageId = "page-1";
const markdownKey = `libraries/notebook/${pageId}.md`;
const jsonKey = `libraries/notebook/${pageId}.json`;
const document = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
};

type SchemaKind = "legacy" | "current";

function request(method: string, headers: Record<string, string> = {
  "Cf-Access-Authenticated-User-Email": email,
}): Request {
  return new Request("https://example.com/api/pages", { method, headers });
}

function bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function r2Mock(initial: Record<string, string> = {}) {
  const objects = new Map(Object.entries(initial).map(([key, value]) => [key, bytes(value)]));
  return {
    objects,
    put: vi.fn(async (key: string, value: Uint8Array) => {
      objects.set(key, value);
    }),
    get: vi.fn(async (key: string) => {
      const value = objects.get(key);
      if (!value) return null;
      return {
        arrayBuffer: async () => value.buffer.slice(
          value.byteOffset,
          value.byteOffset + value.byteLength,
        ) as ArrayBuffer,
      };
    }),
    delete: vi.fn(async (key: string) => {
      objects.delete(key);
    }),
  };
}

function record(overrides: Partial<PageRecord> = {}): PageRecord {
  return {
    id: pageId,
    r2_key: markdownKey,
    title: "Original",
    creator_email: email,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function columns(kind: SchemaKind) {
  const common = [
    { name: "id", type: "TEXT" },
    { name: "r2_key", type: "TEXT" },
    { name: "title", type: "TEXT" },
    { name: "creator_email", type: "TEXT" },
  ];
  if (kind === "legacy") {
    return [
      ...common,
      { name: "user_id", type: "TEXT" },
      { name: "created_at", type: "INTEGER" },
      { name: "updated_at", type: "INTEGER" },
    ];
  }
  return [
    ...common,
    { name: "created_at", type: "TEXT" },
    { name: "updated_at", type: "TEXT" },
  ];
}

function d1Mock(kind: SchemaKind, existing: PageRecord | null = null) {
  const run = vi.fn(async () => ({ success: true }));
  const first = vi.fn(async () => existing);
  const all = vi.fn(async () => ({ results: existing ? [existing] : [] }));
  const bind = vi.fn(() => ({ first, all, run }));
  const prepare = vi.fn((sql: string) => {
    if (sql === "PRAGMA table_info(pages)") {
      return { all: vi.fn(async () => ({ results: columns(kind) })) };
    }
    return { bind };
  });
  return { prepare, bind, run, first, all };
}

function environment(kind: SchemaKind, existing: PageRecord | null = null) {
  const r2 = r2Mock(existing ? { [existing.r2_key]: "# Original" } : {});
  const d1 = d1Mock(kind, existing);
  const env = { R2: r2, D1: { prepare: d1.prepare } } as unknown as Env;
  return { env, r2, d1 };
}

describe("notebook pages", () => {
  it("creates JSON pages with the deployed legacy schema", async () => {
    const { env, r2, d1 } = environment("legacy");

    const result = await createPage(env, request("POST"), {
      title: "Hello",
      content: document,
      format: "json",
    });

    expect(result.format).toBe("json");
    expect(result.key).toMatch(/\.json$/);
    expect(result.content).toEqual(document);
    expect(r2.put).toHaveBeenCalledOnce();
    expect(d1.bind).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/\.json$/),
      "Hello",
      expect.any(Number),
      expect.any(Number),
      email,
      email,
    );
  });

  it("creates pages with the fresh schema", async () => {
    const { env, d1 } = environment("current");

    await createPage(env, request("POST"), {
      title: "Hello",
      content: document,
      format: "json",
    });

    expect(d1.bind).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/\.json$/),
      "Hello",
      expect.any(String),
      expect.any(String),
      email,
    );
  });

  it("updates a legacy Markdown page and moves it to a JSON R2 key", async () => {
    const existing = record({
      user_id: email,
      creator_email: null,
      created_at: 1_767_225_600_000,
      updated_at: 1_767_225_600_000,
    });
    const { env, r2, d1 } = environment("legacy", existing);

    const result = await updatePage(env, request("PUT"), pageId, {
      title: "Updated",
      content: document,
      format: "json",
    });

    expect(result.key).toBe(jsonKey);
    expect(result.format).toBe("json");
    expect(result.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(r2.put).toHaveBeenCalledWith(jsonKey, expect.any(Uint8Array), expect.any(Object));
    expect(r2.delete).toHaveBeenCalledWith(markdownKey);
    expect(d1.bind).toHaveBeenCalledWith(
      jsonKey,
      "Updated",
      expect.any(Number),
      email,
      email,
      pageId,
      email,
      email,
    );
  });

  it("reads a legacy Markdown page without changing its format", async () => {
    const existing = record({
      user_id: email,
      creator_email: null,
      created_at: 1_767_225_600_000,
      updated_at: 1_767_225_600_000,
    });
    const { env, r2 } = environment("legacy", existing);

    const result = await getPage(env, request("GET"), pageId);

    expect(result.format).toBe("markdown");
    expect(result.content).toBe("# Original");
    expect(result.key).toBe(markdownKey);
    expect(result.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(r2.put).not.toHaveBeenCalled();
  });

  it("rejects requests without an authenticated Access identity", async () => {
    const { env, r2 } = environment("legacy");

    await expect(createPage(env, request("POST", {}), {
      title: "Hello",
      content: document,
      format: "json",
    })).rejects.toMatchObject({ status: 401 });
    expect(r2.put).not.toHaveBeenCalled();
  });
});
