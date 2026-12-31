export interface ChatMessage {
	role: "system" | "user" | "assistant";
	content: string;
}

export interface ChatSession {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
}

export interface UploadedFile {
	key: string;
	name: string;
	size: number;
	contentType: string;
	uploadedAt: string;
}

export interface SourceDirectory {
	name: string;
	path: string;
}

export interface SourceFile {
	key: string;
	name: string;
	size: number;
	contentType: string;
	uploadedAt: string;
	status: "pending" | "indexed" | "unsupported" | "error" | "unindexed";
	indexedAt: string | null;
	indexingError: string | null;
}

export interface SourceBrowseResult {
	prefix: string;
	directories: SourceDirectory[];
	files: SourceFile[];
}

export interface SourceIndexResult {
	indexed: number;
	skipped: number;
	unsupported: number;
	errors: Array<{ key: string; error: string }>;
	nextCursor: string | null;
}
