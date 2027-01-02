import type {
	Env,
	PageContent,
	PageDetail,
	PageFormat,
	PageListEntry,
	PageRecord,
} from "./types";
import { NOTEBOOK_PREFIX } from "./notebook";

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_BYTES = 1024 * 1024;
const PAGE_COLUMNS = "id, r2_key, title, creator_email, created_at, updated_at";
const FORMAT_CONFIG = {
	markdown: { extension: "md", contentType: "text/markdown; charset=utf-8" },
	json: { extension: "json", contentType: "application/json; charset=utf-8" },
} as const;

export interface PageInput {
	title?: unknown;
	content?: unknown;
	format?: unknown;
}

interface NormalizedPageInput {
	title: string;
	format: PageFormat;
	extension: string;
	contentType: string;
	bytes: Uint8Array;
	content: PageContent;
}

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

function formatFromKey(key: string): PageFormat {
	return key.endsWith(".json") ? "json" : "markdown";
}

function pageKey(id: string, format: PageFormat): string {
	return `${NOTEBOOK_PREFIX}${id}.${FORMAT_CONFIG[format].extension}`;
}

function pageListEntry(page: PageRecord): PageListEntry {
	return {
		id: page.id,
		title: page.title,
		key: page.r2_key,
		format: formatFromKey(page.r2_key),
		createdAt: page.created_at,
		updatedAt: page.updated_at,
	};
}

function normalizeFormat(value: unknown, fallback: PageFormat = "markdown"): PageFormat {
	if (value === undefined) return fallback;
	if (value !== "markdown" && value !== "json") {
		throw new PageError("Page format must be markdown or json");
	}
	return value;
}

function normalizeTitle(value: unknown, fallback?: string): string {
	const candidate = value === undefined ? fallback : value;
	if (typeof candidate !== "string" || !candidate.trim()) {
		throw new PageError("Page title is required");
	}
	const title = candidate.trim();
	if (title.length > MAX_TITLE_LENGTH) throw new PageError("Page title is too long");
	return title;
}

function normalizeContent(value: unknown, format: PageFormat): Omit<NormalizedPageInput, "title" | "format" | "extension"> {
	if (format === "markdown") {
		if (typeof value !== "string" || !value.trim()) {
			throw new PageError("Markdown content is required");
		}
		const bytes = new TextEncoder().encode(value);
		if (bytes.byteLength > MAX_CONTENT_BYTES) throw new PageError("Markdown content is too large");
		return { bytes, content: value, contentType: FORMAT_CONFIG.markdown.contentType };
	}

	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new PageError("Tiptap JSON content is required");
	}
	const document = value as Record<string, unknown>;
	if (document.type !== "doc") {
		throw new PageError("Tiptap JSON content must be a doc object");
	}
	const serialized = JSON.stringify(document);
	if (!serialized) throw new PageError("Tiptap JSON content could not be serialized");
	const bytes = new TextEncoder().encode(serialized);
	if (bytes.byteLength > MAX_CONTENT_BYTES) throw new PageError("Page content is too large");
	return { bytes, content: document, contentType: FORMAT_CONFIG.json.contentType };
}

function normalizeInput(input: PageInput, fallback?: { title: string; format: PageFormat }): NormalizedPageInput {
	const format = normalizeFormat(input.format, fallback?.format);
	return {
		title: normalizeTitle(input.title, fallback?.title),
		format,
		extension: FORMAT_CONFIG[format].extension,
		...normalizeContent(input.content, format),
	};
}

function originalName(title: string, extension: string): string {
	return `${title.replace(/[\r\n"\\]/g, "_")}.${extension}`;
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
	input: PageInput,
): Promise<PageDetail> {
	const creatorEmail = creatorEmailFromRequest(request);
	const normalized = normalizeInput(input);
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const key = pageKey(id, normalized.format);
	await env.R2.put(key, normalized.bytes, {
		httpMetadata: { contentType: normalized.contentType },
		customMetadata: {
			creatorEmail,
			originalName: originalName(normalized.title, normalized.extension),
		},
	});
	const record: PageRecord = {
		id,
		r2_key: key,
		title: normalized.title,
		creator_email: creatorEmail,
		created_at: now,
		updated_at: now,
	};
	try {
		await env.D1.prepare(
			`INSERT INTO pages (id, r2_key, title, creator_email, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?)`,
		).bind(id, key, normalized.title, creatorEmail, now, now).run();
	} catch (error) {
		await env.R2.delete(key).catch(() => {});
		throw error;
	}

	return { ...pageListEntry(record), content: normalized.content };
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
	const text = new TextDecoder().decode(await object.arrayBuffer());
	const format = formatFromKey(page.r2_key);
	let content: PageContent = text;
	if (format === "json") {
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch {
			throw new PageError("Stored page JSON is invalid", 500);
		}
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			throw new PageError("Stored page JSON is invalid", 500);
		}
		content = parsed as Record<string, unknown>;
	}
	return { ...pageListEntry(page), content };
}

export async function updatePage(
	env: Env,
	request: Request,
	id: string,
	input: PageInput,
): Promise<PageDetail> {
	const creatorEmail = creatorEmailFromRequest(request);
	const page = await findPage(env, creatorEmail, id);
	const existingFormat = formatFromKey(page.r2_key);
	const normalized = normalizeInput(input, { title: page.title, format: existingFormat });
	const now = new Date().toISOString();
	const nextKey = normalized.format === existingFormat
		? page.r2_key
		: pageKey(page.id, normalized.format);
	const nextRecord: PageRecord = {
		...page,
		r2_key: nextKey,
		title: normalized.title,
		updated_at: now,
	};
	const metadata = {
		httpMetadata: { contentType: normalized.contentType },
		customMetadata: {
			creatorEmail,
			originalName: originalName(normalized.title, normalized.extension),
		},
	};

	if (nextKey !== page.r2_key) {
		await env.R2.put(nextKey, normalized.bytes, metadata);
		try {
			await env.D1.prepare(
				`UPDATE pages SET r2_key = ?, title = ?, updated_at = ? WHERE id = ? AND creator_email = ?`,
			).bind(nextKey, normalized.title, now, id, creatorEmail).run();
		} catch (error) {
			await env.R2.delete(nextKey).catch(() => {});
			throw error;
		}
		await env.R2.delete(page.r2_key).catch(() => {});
	} else {
		await env.R2.put(page.r2_key, normalized.bytes, metadata);
		await env.D1.prepare(
			`UPDATE pages SET title = ?, updated_at = ? WHERE id = ? AND creator_email = ?`,
		).bind(normalized.title, now, id, creatorEmail).run();
	}

	return { ...pageListEntry(nextRecord), content: normalized.content };
}
