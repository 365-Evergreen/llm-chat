/**
 * Type definitions for the LLM chat application.
 */

export interface Env {
	/** Binding for the Workers AI API. */
	AI: Ai;

	/** Binding for static assets. */
	ASSETS: { fetch: (request: Request) => Promise<Response> };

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
