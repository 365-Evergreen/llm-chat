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
const FORMAT_CONFIG = {
	markdown: { extension: "md", contentType: "text/markdown; charset=utf-8" },
	json: { extension: "json", contentType: "application/json; charset=utf-8" },
} as const;

interface PageSchema {
	hasUserId: boolean;
	hasCreatorEmail: boolean;
	integerTimestamps: boolean;
}

export interface PageIdentity {
	email: string;
	uuid: string;
	owner: string;
	aliases: string[];
}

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

const schemaCache = new WeakMap<D1Database, Promise<PageSchema>>();

export class PageError extends Error {
	status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = "PageError";
		this.status = status;
	}
}

function headerValue(request: Request, name: string): string {
	return request.headers.get(name)?.trim() ?? "";
}

function validEmail(value: string): boolean {
	return value.length > 0 && value.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(value);
}

export function pageIdentityFromRequest(request: Request): PageIdentity {
	const email = headerValue(request, "Cf-Access-Authenticated-User-Email").toLowerCase();
	const uuid = headerValue(request, "Cf-Access-Authenticated-User-Uuid");
	if (email && !validEmail(email)) {
		throw new PageError("The Cloudflare Access email is invalid", 401);
	}
	if (!email && !uuid) {
		throw new PageError("An authenticated Cloudflare Access user is required", 401);
	}
	const aliases = [...new Set([email, uuid].filter(Boolean))];
	return { email, uuid, owner: email || uuid, aliases };
}

export function creatorEmailFromRequest(request: Request): string {
	const email = headerValue(request, "Cf-Access-Authenticated-User-Email").toLowerCase();
	if (!validEmail(email)) {
		throw new PageError("An authenticated Cloudflare Access email is required", 401);
	}
	return email;
}

async function getPageSchema(env: Env): Promise<PageSchema> {
	const cached = schemaCache.get(env.D1);
	if (cached) return cached;

	const pending = env.D1.prepare("PRAGMA table_info(pages)")
		.all<{ name: string; type: string }>()
		.then(({ results }) => {
			const columns = new Map(results.map((column) => [column.name, (column.type ?? "").toUpperCase()] as const));
			if (!columns.has("id") || !columns.has("r2_key")) {
				throw new Error("The pages table is not initialized");
			}
			return {
				hasUserId: columns.has("user_id"),
				hasCreatorEmail: columns.has("creator_email"),
				integerTimestamps: ["created_at", "updated_at"].every((name) =>
					(columns.get(name) ?? "").includes("INT"),
				),
			};
		})
		.catch((error) => {
			schemaCache.delete(env.D1);
			throw error;
		});
	schemaCache.set(env.D1, pending);
	return pending;
}

function timestampValue(schema: PageSchema, date: Date): string | number {
	return schema.integerTimestamps ? date.getTime() : date.toISOString();
}

function timestampToIso(value: string | number): string {
	if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))) {
		const numeric = Number(value);
		const date = new Date(numeric < 1_000_000_000_000 ? numeric * 1000 : numeric);
		if (!Number.isNaN(date.getTime())) return date.toISOString();
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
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
		createdAt: timestampToIso(page.created_at),
		updatedAt: timestampToIso(page.updated_at),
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

function pageColumns(schema: PageSchema): string {
	return [
		"id",
		"r2_key",
		"title",
		schema.hasCreatorEmail ? "creator_email" : "NULL AS creator_email",
		schema.hasUserId ? "user_id" : "NULL AS user_id",
		"created_at",
		"updated_at",
	].join(", ");
}

function ownershipConditions(schema: PageSchema, aliases: string[]): { sql: string; params: string[] } {
	const columns = [
		...(schema.hasCreatorEmail ? ["creator_email"] : []),
		...(schema.hasUserId ? ["user_id"] : []),
	];
	if (columns.length === 0 || aliases.length === 0) {
		throw new PageError("Pages ownership metadata is not configured", 500);
	}
	const conditions = aliases.flatMap((alias) => columns.map((column) => `${column} = ?`));
	return {
		sql: conditions.join(" OR "),
		params: aliases.flatMap((alias) => columns.map(() => alias)),
	};
}

function identityFromOwner(owner: string): PageIdentity {
	return { email: owner, uuid: "", owner, aliases: [owner] };
}

async function findPage(
	env: Env,
	identity: PageIdentity,
	id: string,
	schema: PageSchema,
): Promise<PageRecord> {
	const ownership = ownershipConditions(schema, identity.aliases);
	const page = await env.D1.prepare(
		`SELECT ${pageColumns(schema)} FROM pages WHERE id = ? AND (${ownership.sql})`,
	).bind(id, ...ownership.params).first<PageRecord>();
	if (!page) throw new PageError("Page not found", 404);
	return page;
}

export async function getPageRecordByKey(
	env: Env,
	identity: PageIdentity | string,
	key: string,
): Promise<PageRecord> {
	const resolvedIdentity = typeof identity === "string" ? identityFromOwner(identity) : identity;
	const schema = await getPageSchema(env);
	const ownership = ownershipConditions(schema, resolvedIdentity.aliases);
	const page = await env.D1.prepare(
		`SELECT ${pageColumns(schema)} FROM pages WHERE r2_key = ? AND (${ownership.sql})`,
	).bind(key, ...ownership.params).first<PageRecord>();
	if (!page) throw new PageError("Page not found", 404);
	return page;
}

export async function createPage(
	env: Env,
	request: Request,
	input: PageInput,
): Promise<PageDetail> {
	const identity = pageIdentityFromRequest(request);
	const schema = await getPageSchema(env);
	const normalized = normalizeInput(input);
	const id = crypto.randomUUID();
	const date = new Date();
	const timestamp = timestampValue(schema, date);
	const key = pageKey(id, normalized.format);
	await env.R2.put(key, normalized.bytes, {
		httpMetadata: { contentType: normalized.contentType },
		customMetadata: {
			creatorEmail: identity.email || identity.owner,
			originalName: originalName(normalized.title, normalized.extension),
		},
	});

	const columns = ["id", "r2_key", "title", "created_at", "updated_at"];
	const values: unknown[] = [id, key, normalized.title, timestamp, timestamp];
	if (schema.hasCreatorEmail) {
		columns.push("creator_email");
		values.push(identity.email || identity.owner);
	}
	if (schema.hasUserId) {
		columns.push("user_id");
		values.push(identity.owner);
	}
	const record: PageRecord = {
		id,
		r2_key: key,
		title: normalized.title,
		creator_email: schema.hasCreatorEmail ? identity.email || identity.owner : null,
		user_id: schema.hasUserId ? identity.owner : null,
		created_at: timestamp,
		updated_at: timestamp,
	};
	try {
		await env.D1.prepare(
			`INSERT INTO pages (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
		).bind(...values).run();
	} catch (error) {
		await env.R2.delete(key).catch(() => {});
		throw error;
	}

	return { ...pageListEntry(record), content: normalized.content };
}

export async function listPages(env: Env, request: Request): Promise<PageListEntry[]> {
	const identity = pageIdentityFromRequest(request);
	const schema = await getPageSchema(env);
	const ownership = ownershipConditions(schema, identity.aliases);
	const { results } = await env.D1.prepare(
		`SELECT ${pageColumns(schema)} FROM pages WHERE (${ownership.sql}) ORDER BY updated_at DESC LIMIT 100`,
	).bind(...ownership.params).all<PageRecord>();
	return results.map(pageListEntry);
}

export async function getPage(env: Env, request: Request, id: string): Promise<PageDetail> {
	const identity = pageIdentityFromRequest(request);
	const schema = await getPageSchema(env);
	const page = await findPage(env, identity, id, schema);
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
	const identity = pageIdentityFromRequest(request);
	const schema = await getPageSchema(env);
	const page = await findPage(env, identity, id, schema);
	const existingFormat = formatFromKey(page.r2_key);
	const normalized = normalizeInput(input, { title: page.title, format: existingFormat });
	const timestamp = timestampValue(schema, new Date());
	const nextKey = normalized.format === existingFormat
		? page.r2_key
		: pageKey(page.id, normalized.format);
	const nextRecord: PageRecord = {
		...page,
		r2_key: nextKey,
		title: normalized.title,
		creator_email: schema.hasCreatorEmail
			? identity.email || page.creator_email || identity.owner
			: null,
		user_id: schema.hasUserId ? page.user_id || identity.owner : null,
		updated_at: timestamp,
	};
	const metadata = {
		httpMetadata: { contentType: normalized.contentType },
		customMetadata: {
			creatorEmail: identity.email || identity.owner,
			originalName: originalName(normalized.title, normalized.extension),
		},
	};

	const assignments: string[] = [];
	const values: unknown[] = [];
	if (nextKey !== page.r2_key) {
		assignments.push("r2_key = ?");
		values.push(nextKey);
	}
	assignments.push("title = ?", "updated_at = ?");
	values.push(normalized.title, timestamp);
	if (schema.hasUserId) {
		assignments.push("user_id = ?");
		values.push(nextRecord.user_id || identity.owner);
	}
	if (schema.hasCreatorEmail) {
		assignments.push("creator_email = ?");
		values.push(nextRecord.creator_email || identity.owner);
	}
	const ownership = ownershipConditions(schema, identity.aliases);
	const update = async () => {
		await env.D1.prepare(
			`UPDATE pages SET ${assignments.join(", ")} WHERE id = ? AND (${ownership.sql})`,
		).bind(...values, id, ...ownership.params).run();
	};

	if (nextKey !== page.r2_key) {
		await env.R2.put(nextKey, normalized.bytes, metadata);
		try {
			await update();
		} catch (error) {
			await env.R2.delete(nextKey).catch(() => {});
			throw error;
		}
		await env.R2.delete(page.r2_key).catch(() => {});
	} else {
		await env.R2.put(page.r2_key, normalized.bytes, metadata);
		await update();
	}

	return { ...pageListEntry(nextRecord), content: normalized.content };
}
