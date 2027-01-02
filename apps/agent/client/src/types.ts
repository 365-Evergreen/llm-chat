import type { EditorContent } from "@e365agent/page-editor";

export type NotebookPageFormat = "markdown" | "json";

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

export interface AgentTask {
	id: string;
	title: string;
	workflow: string;
	binding: string;
	classname: string;
	created_at: string;
}

export type AgentTaskParameterType = "text" | "number" | "boolean";

export interface AgentTaskParameter {
	name: string;
	label: string;
	type: AgentTaskParameterType;
	required: boolean;
	default?: string | number | boolean;
	description?: string;
}

export interface AgentTaskDetails {
	task: AgentTask;
	parameters: AgentTaskParameter[];
}

export interface AgentTaskRunResult {
	instanceId: string;
}

export interface NotebookPage {
	id: string;
	title: string;
	key: string;
	format: NotebookPageFormat;
	createdAt: string;
	updatedAt: string;
}

export interface NotebookPageDetail extends NotebookPage {
	content: EditorContent;
}
