import type {
	Env,
	SourceBrowseResult,
	SourceDirectoryEntry,
	SourceFileListEntry,
	SourceFileRecord,
} from "./types";
import { indexSourceFile } from "./knowledge";
import { isNotebookKey } from "./notebook";

const SOURCE_FILE_COLUMNS =
	"id, r2_key, name, content_type, size, content_hash, status, error, created_at, updated_at, indexed_at";

export class SourcePathError extends Error {}

export function normalizeSourceDirectory(value: unknown): string {
	if (value === null || value === undefined || value === "") return "";
	if (typeof value !== "string") throw new SourcePathError("Directory must be a string");
	const normalized = value.replace(/\\/g, "/");
	if (normalized.startsWith("/")) throw new SourcePathError("Directory must be relative to the bucket");
	const segments = normalized.split("/").filter(Boolean);
	if (segments.some((segment) => segment === "." || segment === "..")) {
		throw new SourcePathError("Directory cannot contain '.' or '..'");
	}
	return segments.length ? `${segments.join("/")}/` : "";
}

function normalizeRelativePath(value: unknown, fallback: string): string {
	const raw = typeof value === "string" && value.trim() ? value : fallback;
	if (typeof raw !== "string" || !raw.trim()) throw new SourcePathError("A file name is required");
	const normalized = raw.replace(/\\/g, "/");
	if (normalized.startsWith("/")) throw new SourcePathError("File path must be relative");
	const segments = normalized.split("/").filter(Boolean);
	if (!segments.length || segments.some((segment) => segment === "." || segment === "..")) {
		throw new SourcePathError("File path cannot contain '.' or '..'");
	}
	return segments.join("/");
}

function normalizeFolderName(value: unknown): string {
	if (typeof value !== "string" || !value.trim()) throw new SourcePathError("Folder name is required");
	const name = value.trim();
	if (name === "." || name === ".." || /[\\/]/.test(name)) {
		throw new SourcePathError("Folder name must be a single directory name");
	}
	if (name.length > 128) throw new SourcePathError("Folder name is too long");
	return name;
}

async function ensureSourceDirectory(env: Env, path: string): Promise<void> {
	const directory = normalizeSourceDirectory(path);
	if (!directory) return;
	const segments = directory.split("/").filter(Boolean);
	let current = "";
	for (const segment of segments) {
		current += `${segment}/`;
		if (await env.R2.head(current)) continue;
		await env.R2.put(current, new Uint8Array(), {
			httpMetadata: { contentType: "application/x-directory" },
			customMetadata: { directory: "true" },
		});
	}
}

export async function createSourceDirectory(
	env: Env,
	directory: unknown,
	name: unknown,
): Promise<string> {
	const base = normalizeSourceDirectory(directory);
	const folder = normalizeFolderName(name);
	const path = `${base}${folder}/`;
	if (isNotebookKey(path)) throw new SourcePathError("Notebook pages are managed through the pages API");
	await ensureSourceDirectory(env, path);
	return path;
}

async function uniqueSourceKey(env: Env, directory: string, relativePath: string): Promise<string> {
	const candidate = `${directory}${relativePath}`;
	if (!await env.R2.head(candidate)) return candidate;
	const slash = candidate.lastIndexOf("/");
	const parent = slash >= 0 ? candidate.slice(0, slash + 1) : "";
	const name = slash >= 0 ? candidate.slice(slash + 1) : candidate;
	const dot = name.lastIndexOf(".");
	const stem = dot > 0 ? name.slice(0, dot) : name;
	const extension = dot > 0 ? name.slice(dot) : "";
	return `${parent}${stem}-${crypto.randomUUID()}${extension}`;
}

function uploadedEntry(file: SourceFileRecord): SourceFileListEntry {
	return {
		key: file.r2_key,
		name: file.name,
		size: file.size,
		contentType: file.content_type,
		uploadedAt: file.created_at,
		status: file.status,
		indexedAt: file.indexed_at,
		indexingError: file.error,
	};
}

export async function storeSourceUpload(
	env: Env,
	formData: FormData,
): Promise<SourceFileListEntry> {
	const file = formData.get("file") as File | null;
	if (!file || typeof file === "string") throw new SourcePathError("No file provided");
	const hasCustomPath = formData.has("directory") || formData.has("relativePath");
	const directory = hasCustomPath
		? normalizeSourceDirectory(formData.get("directory"))
		: "uploads/";
	const relativePath = hasCustomPath
		? normalizeRelativePath(formData.get("relativePath"), file.name)
		: `${crypto.randomUUID()}-${file.name}`;
	const key = hasCustomPath
		? await uniqueSourceKey(env, directory, relativePath)
		: `${directory}${relativePath}`;
	if (isNotebookKey(key)) throw new SourcePathError("Notebook pages are managed through the pages API");
	const bytes = new Uint8Array(await file.arrayBuffer());
	const parent = key.includes("/") ? key.slice(0, key.lastIndexOf("/") + 1) : "";
	await ensureSourceDirectory(env, parent);
	await env.R2.put(key, bytes, {
		httpMetadata: { contentType: file.type || "application/octet-stream" },
		customMetadata: { originalName: file.name },
	});
	const sourceFile = await indexSourceFile(env, {
		key,
		name: file.name,
		contentType: file.type,
		bytes,
	});
	return uploadedEntry(sourceFile);
}

function listEntry(
	object: R2Object,
	metadata: SourceFileRecord | null,
): SourceFileListEntry {
	return {
		key: object.key,
		name: metadata?.name ?? object.key.split("/").pop() ?? object.key,
		size: object.size,
		contentType: object.httpMetadata?.contentType ?? metadata?.content_type ?? "application/octet-stream",
		uploadedAt: object.uploaded.toISOString(),
		status: metadata?.status ?? "unindexed",
		indexedAt: metadata?.indexed_at ?? null,
		indexingError: metadata?.error ?? null,
	};
}

export async function browseSources(env: Env, directory: unknown): Promise<SourceBrowseResult> {
	const prefix = normalizeSourceDirectory(directory);
	const directories = new Map<string, SourceDirectoryEntry>();
	const files = new Map<string, SourceFileListEntry>();
	const addDirectory = (path: string) => {
		const normalized = path.endsWith("/") ? path : `${path}/`;
		if (isNotebookKey(normalized) || !normalized.startsWith(prefix)) return;
		const relative = normalized.slice(prefix.length).replace(/\/+$/, "");
		if (!relative || relative.includes("/")) return;
		directories.set(normalized, { name: relative, path: normalized });
	};

	let cursor: string | undefined;
	do {
		const page = await env.R2.list({
			prefix,
			cursor,
			delimiter: "/",
			limit: 100,
			include: ["httpMetadata", "customMetadata"],
		});
		for (const path of page.delimitedPrefixes) addDirectory(path);
		for (const object of page.objects) {
			if (isNotebookKey(object.key)) continue;
			if (object.key.endsWith("/")) {
				if (object.key !== prefix) addDirectory(object.key);
				continue;
			}
			if (object.key.slice(prefix.length).includes("/")) continue;
			const metadata = await env.D1.prepare(
				`SELECT ${SOURCE_FILE_COLUMNS} FROM source_files WHERE r2_key = ?`,
			).bind(object.key).first<SourceFileRecord>();
			files.set(object.key, listEntry(object, metadata));
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);

	return {
		prefix,
		directories: Array.from(directories.values()).sort((a, b) => a.name.localeCompare(b.name)),
		files: Array.from(files.values()).sort((a, b) => a.name.localeCompare(b.name)),
	};
}
