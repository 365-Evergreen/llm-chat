import { DurableObject } from "cloudflare:workers";
import type { ChatMessage, Env } from "./types";

export interface StoredChatMessage extends ChatMessage {
	id: number;
	created_at: string;
}

/**
 * One durable object per chat session. Messages are stored in the object's
 * SQLite database so they survive Worker restarts and deploys.
 */
export class ChatAgent extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.ctx.blockConcurrencyWhile(async () => {
			this.ctx.storage.sql.exec(`
				CREATE TABLE IF NOT EXISTS chat_messages (
					id INTEGER PRIMARY KEY AUTOINCREMENT,
					role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
					content TEXT NOT NULL,
					created_at TEXT NOT NULL
				)
			`);
		});
	}

	async getMessages(): Promise<StoredChatMessage[]> {
		return this.ctx.storage.sql
			.exec("SELECT id, role, content, created_at FROM chat_messages ORDER BY id ASC")
			.toArray() as unknown as StoredChatMessage[];
	}

	async appendMessage(message: ChatMessage): Promise<StoredChatMessage> {
		if (message.role === "system" || !message.content.trim()) {
			throw new Error("Only non-empty user and assistant messages can be stored");
		}
		const createdAt = new Date().toISOString();
		this.ctx.storage.sql.exec(
			"INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)",
			message.role,
			message.content,
			createdAt,
		);
		return this.ctx.storage.sql
			.exec("SELECT id, role, content, created_at FROM chat_messages ORDER BY id DESC LIMIT 1")
			.one() as unknown as StoredChatMessage;
	}

	async replaceMessages(messages: ChatMessage[]): Promise<void> {
		this.ctx.storage.transactionSync(() => {
			this.ctx.storage.sql.exec("DELETE FROM chat_messages");
			for (const message of messages) {
				if (message.role === "system" || !message.content.trim()) continue;
				this.ctx.storage.sql.exec(
					"INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)",
					message.role,
					message.content,
					new Date().toISOString(),
				);
			}
		});
	}

	async clearMessages(): Promise<void> {
		this.ctx.storage.sql.exec("DELETE FROM chat_messages");
	}
}
