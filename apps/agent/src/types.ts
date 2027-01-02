/**
 * Type definitions for the LLM chat application.
 */

export interface Env extends Cloudflare.Env {
	/** Binding for the Workers AI API. */
	AI: Ai;

	/** Binding for static assets. */
	ASSETS: Fetcher;

	/** Binding for D1 database (chat history persistence). */
	D1: D1Database;

	/** Binding for R2 bucket (file uploads). */
	R2: R2Bucket;

	/** Durable Object storage for one conversation per instance. */
	ChatAgent: DurableObjectNamespace<import("./chat-agent").ChatAgent>;
}

/** Represents a chat message. */
export interface ChatMessage {
	role: "system" | "user" | "assistant";
	content: string;
}

/** Represents a chat session stored in D1. */
export interface ChatSession {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
}

/** Represents a chat message stored in D1. */
export interface StoredMessage {
	id: number;
	session_id: string;
	role: "user" | "assistant";
	content: string;
	created_at: string;
}

/** Represents a file stored in R2. */
export interface StoredFile {
	key: string;
	name: string;
	size: number;
	contentType: string;
	uploadedAt: string;
}

export type SourceFileStatus = "pending" | "indexed" | "unsupported" | "error";

/** Metadata and indexing state for an R2 source object. */
export interface SourceFileRecord {
	id: string;
	r2_key: string;
	name: string;
	content_type: string;
	size: number;
	content_hash: string;
	status: SourceFileStatus;
	error: string | null;
	created_at: string;
	updated_at: string;
	indexed_at: string | null;
}

/** A D1 FTS match; the original document remains in R2. */
export interface SourceMatch {
	fileId: string;
	r2Key: string;
	name: string;
	chunkIndex: number;
	excerpt: string;
}

export interface RetrievedSourceDocument {
	fileId: string;
	r2Key: string;
	name: string;
	content: string;
	truncated: boolean;
}

export interface SourceRetrieval {
	matches: SourceMatch[];
	documents: RetrievedSourceDocument[];
}

export interface SourceDirectoryEntry {
	name: string;
	path: string;
}

export interface SourceFileListEntry {
	key: string;
	name: string;
	size: number;
	contentType: string;
	uploadedAt: string;
	status: SourceFileStatus | "unindexed";
	indexedAt: string | null;
	indexingError: string | null;
}

export interface SourceBrowseResult {
	prefix: string;
	directories: SourceDirectoryEntry[];
	files: SourceFileListEntry[];
}

export type PageFormat = "markdown" | "json";
export type PageContent = string | Record<string, unknown>;

/** Internal ownership metadata for a notebook page. */
export interface PageRecord {
	id: string;
	r2_key: string;
	title: string;
	creator_email: string | null;
	user_id?: string | null;
	created_at: string | number;
	updated_at: string | number;
}

/** Public metadata for a page owned by the current creator. */
export interface PageListEntry {
	id: string;
	title: string;
	key: string;
	format: PageFormat;
	createdAt: string;
	updatedAt: string;
}

export interface PageDetail extends PageListEntry {
	content: PageContent;
}
