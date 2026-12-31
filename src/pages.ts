import type { Env, PageDetail, PageListEntry, PageRecord } from "./types";
import { NOTEBOOK_PREFIX } from "./notebook";

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_BYTES = 1024 * 1024;
const PAGE_COLUMNS = "id, r2_key, title, creator_email, created_at, updated_at";

export class PageError extends Error {
	status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = "PageError";
		this.status = status;
	}
}

export function creatorEmailFromRequest(request: Request): string {
	const email = request.headers.get("Cf-Access-Authenticated-User-Email")?.trim().toLowerCase() ?? "";
	if (!email || !/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 320) {
		throw new PageError("An authenticated Cloudflare Access email is required", 401);
	}
	return email;
}

function pageListEntry(page: PageRecord): PageListEntry {
	return {
		id: page.id,
		title: page.title,
		key: page.r2_key,
		createdAt: page.created_at,
		updatedAt: page.updated_at,
	};
}

async function findPage(env: Env, creatorEmail: string, id: string): Promise<PageRecord> {
	const page = await env.D1.prepare(
		`SELECT ${PAGE_COLUMNS} FROM pages WHERE id = ? AND creator_email = ?`,
	).bind(id, creatorEmail).first<PageRecord>();
	if (!page) throw new PageError("Page not found", 404);
	return page;
}

export async function getPageRecordByKey(
	env: Env,
	creatorEmail: string,
	key: string,
): Promise<PageRecord> {
	const page = await env.D1.prepare(
		`SELECT ${PAGE_COLUMNS} FROM pages WHERE r2_key = ? AND creator_email = ?`,
	).bind(key, creatorEmail).first<PageRecord>();
	if (!page) throw new PageError("Page not found", 404);
	return page;
}

export async function createPage(
	env: Env,
	request: Request,
	input: { title?: unknown; content?: unknown },
): Promise<PageDetail> {
	const creatorEmail = creatorEmailFromRequest(request);
	if (typeof input.title !== "string" || !input.title.trim()) {
		throw new PageError("Page title is required");
	}
	const title = input.title.trim();
	if (title.length > MAX_TITLE_LENGTH) throw new PageError("Page title is too long");
	if (typeof input.content !== "string" || !input.content.trim()) {
		throw new PageError("Markdown content is required");
	}
	const content = input.content;
	const bytes = new TextEncoder().encode(content);
	if (bytes.byteLength > MAX_CONTENT_BYTES) throw new PageError("Markdown content is too large");

	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const key = `${NOTEBOOK_PREFIX}${id}.md`;
	await env.R2.put(key, bytes, {
		httpMetadata: { contentType: "text/markdown; charset=utf-8" },
		customMetadata: { creatorEmail, originalName: `${title.replace(/[\r\n"\\]/g, "_")}.md` },
	});
	try {
		await env.D1.prepare(
			`INSERT INTO pages (id, r2_key, title, creator_email, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?)`,
		).bind(id, key, title, creatorEmail, now, now).run();
	} catch (error) {
		await env.R2.delete(key).catch(() => {});
		throw error;
	}

	return { ...pageListEntry({ id, r2_key: key, title, creator_email: creatorEmail, created_at: now, updated_at: now }), content };
}

export async function listPages(env: Env, request: Request): Promise<PageListEntry[]> {
	const creatorEmail = creatorEmailFromRequest(request);
	const { results } = await env.D1.prepare(
		`SELECT ${PAGE_COLUMNS} FROM pages WHERE creator_email = ? ORDER BY updated_at DESC LIMIT 100`,
	).bind(creatorEmail).all<PageRecord>();
	return results.map(pageListEntry);
}

export async function getPage(env: Env, request: Request, id: string): Promise<PageDetail> {
	const creatorEmail = creatorEmailFromRequest(request);
	const page = await findPage(env, creatorEmail, id);
	const object = await env.R2.get(page.r2_key);
	if (!object) throw new PageError("Page not found", 404);
	const content = new TextDecoder().decode(await object.arrayBuffer());
	return { ...pageListEntry(page), content };
}
