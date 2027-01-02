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

function request(method: string): Request {
  return new Request("https://example.com/api/pages", {
    method,
    headers: { "Cf-Access-Authenticated-User-Email": email },
  });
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

describe("notebook pages", () => {
  it("creates a Tiptap JSON page in R2", async () => {
    const r2 = r2Mock();
    const run = vi.fn(async () => ({ success: true }));
    const bind = vi.fn(() => ({ run }));
    const env = {
      R2: r2,
      D1: { prepare: () => ({ bind }) },
    } as unknown as Env;

    const result = await createPage(env, request("POST"), {
      title: "Hello",
      content: document,
      format: "json",
    });

    expect(result.format).toBe("json");
    expect(result.key).toMatch(/\.json$/);
    expect(result.content).toEqual(document);
    expect(r2.put).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
  });

  it("updates a Markdown page and moves it to a JSON R2 key", async () => {
    const existing = record();
    const r2 = r2Mock({ [markdownKey]: "# Original" });
    const first = vi.fn(async () => existing);
    const run = vi.fn(async () => ({ success: true }));
    const bind = vi.fn(() => ({ first, run }));
    const env = {
      R2: r2,
      D1: { prepare: () => ({ bind }) },
    } as unknown as Env;

    const result = await updatePage(env, request("PUT"), pageId, {
      title: "Updated",
      content: document,
      format: "json",
    });

    expect(result.key).toBe(jsonKey);
    expect(result.format).toBe("json");
    expect(r2.put).toHaveBeenCalledWith(jsonKey, expect.any(Uint8Array), expect.any(Object));
    expect(r2.delete).toHaveBeenCalledWith(markdownKey);
    expect(bind).toHaveBeenCalledWith(jsonKey, "Updated", expect.any(String), pageId, email);
  });

  it("reads an existing Markdown page without changing its format", async () => {
    const existing = record();
    const r2 = r2Mock({ [markdownKey]: "# Original" });
    const first = vi.fn(async () => existing);
    const bind = vi.fn(() => ({ first }));
    const env = {
      R2: r2,
      D1: { prepare: () => ({ bind }) },
    } as unknown as Env;

    const result = await getPage(env, request("GET"), pageId);

    expect(result.format).toBe("markdown");
    expect(result.content).toBe("# Original");
    expect(result.key).toBe(markdownKey);
    expect(r2.put).not.toHaveBeenCalled();
  });
});
