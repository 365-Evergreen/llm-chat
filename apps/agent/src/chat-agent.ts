import { Think, type StreamCallback, type TurnConfig, type TurnContext } from "@cloudflare/think";
import { generateText, tool, type ModelMessage, type UIMessage } from "ai";
import { z } from "zod";
import { chatTitleFromPrompt, normalizeChatTitle } from "./chat-title";
import { formatKnowledgeContext, retrieveKnowledge } from "./knowledge";
import { STARTER_SOURCE_PREFIX, projectFolderUrl, projectIdFromName } from "./projects";
import type { ChatMessage, Env } from "./types";

const MODEL_ID = "@cf/deepseek-ai/deepseek-v4.1-flash-1214";
const SYSTEM_PROMPT = `You are a helpful, friendly assistant. Provide concise and accurate responses.

When the user asks to create a new project from a starter:
1. If they have not provided a project name, ask for the project name and do not call any tools yet.
2. Once they provide a name, call scaffold_project with that exact name. The starter files are in the R2 prefix repos/react-starter.
3. After the tool returns, say that scaffolding has started and provide the project folder URL exactly as returned. Do not claim the project is complete until the workflow finishes.`;

interface LegacyChatMessage {
	id: number;
	role: "user" | "assistant";
	content: string;
	created_at: string;
}

function toUIMessage(message: ChatMessage, id?: string): UIMessage {
	return {
		id: id ?? crypto.randomUUID(),
		role: message.role,
		parts: [{ type: "text", text: message.content }],
	};
}

function textFromUIMessage(message: UIMessage): string {
	return message.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("");
}

function modelMessageText(message: ModelMessage): string {
	if (typeof message.content === "string") return message.content;
	return message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("");
}

function fromUIMessage(message: UIMessage): ChatMessage | null {
	if (message.role === "system") return null;
	const content = textFromUIMessage(message);
	return content ? { role: message.role, content } : null;
}

function parseChatMessages(value: unknown): ChatMessage[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item): ChatMessage[] => {
		if (!item || typeof item !== "object") return [];
		const { role, content } = item as Partial<ChatMessage>;
		if (
			(role !== "user" && role !== "assistant" && role !== "system") ||
			typeof content !== "string" ||
			!content.trim()
		) {
			return [];
		}
		return [{ role, content }];
	});
}

/** One Think agent per chat session, with a flat-message adapter for the existing HTTP API. */
export class ChatAgent extends Think<Env> {
	override getModel() {
		return MODEL_ID;
	}

	override getSystemPrompt() {
		return SYSTEM_PROMPT;
	}

	override getTools() {
		return {
			search_knowledge: tool({
				description: "Search the user's uploaded knowledge sources for relevant documents.",
				inputSchema: z.object({
					query: z.string().min(1).describe("Keywords or a question to search for"),
				}),
				execute: async ({ query }) => {
					const context = formatKnowledgeContext(await retrieveKnowledge(this.env, query));
					return context || "No relevant knowledge sources found.";
				},
			}),
			scaffold_project: tool({
				description: "Start creating a React project from the R2 starter prefix. Only call this after the user has explicitly provided the project name.",
				inputSchema: z.object({
					projectName: z.string().trim().min(1).max(100).describe("The project name supplied by the user"),
				}),
				execute: async ({ projectName }) => {
					const projectId = projectIdFromName(projectName);
					const instance = await this.env.SCAFFOLD_REACT_PROJECT_WORKFLOW.create({
						id: `scaffold-${projectId}`,
						params: { projectId, sourcePrefix: STARTER_SOURCE_PREFIX },
					});
					return {
						status: "started",
						projectId,
						sourcePrefix: STARTER_SOURCE_PREFIX,
						instanceId: instance.id,
						url: projectFolderUrl(projectId),
					};
				},
			}),
		};
	}

	async generateChatTitle(initialPrompt: string): Promise<string> {
		try {
			await this.ensureReady();
			const result = await generateText({
				model: this.resolveModel(),
				system: "You write brief descriptive chat titles. Return only the title, using at most eight words and no quotes or explanation.",
				prompt: `Summarize the initial user message for a chat history title:\n${initialPrompt}`,
			});
			return normalizeChatTitle(result.text, initialPrompt);
		} catch (error) {
			console.error("Failed to generate chat title", error);
			return chatTitleFromPrompt(initialPrompt);
		}
	}

	override async onStart(): Promise<void> {
		await super.onStart();
		await this.migrateLegacyMessages();
	}

	override async beforeTurn(ctx: TurnContext): Promise<TurnConfig | void> {
		const latestUser = [...ctx.messages].reverse().find((message) => message.role === "user");
		const query = latestUser ? modelMessageText(latestUser) : "";
		if (!query.trim()) return;
		const knowledge = formatKnowledgeContext(await retrieveKnowledge(this.env, query));
		if (!knowledge) return;
		return { instructions: `${ctx.system}${knowledge}` };
	}

	override async onRequest(request: Request): Promise<Response> {
		if (request.method !== "POST" || new URL(request.url).pathname !== "/api/chat") {
			return super.onRequest(request);
		}
		try {
			const body = await request.json() as { chatId?: unknown; message?: unknown; messages?: unknown };
			const chatId = typeof body.chatId === "string" && body.chatId ? body.chatId : "default";
			if (typeof body.message === "string" && body.message.trim()) {
				return this.streamChat(body.message.trim(), chatId, request.signal);
			}

			const messages = parseChatMessages(body.messages).filter((message) => message.role !== "system");
			if (messages.length === 0 || !messages.some((message) => message.role === "user")) {
				return Response.json({ error: "message or messages are required" }, { status: 400 });
			}
			await this.ensureReady();
			await this.clearMessages();
			return this.streamChat(messages.map((message) => toUIMessage(message)), chatId, request.signal);
		} catch (error) {
			return Response.json(
				{ error: error instanceof Error ? error.message : "Failed to process request" },
				{ status: 500 },
			);
		}
	}

	async getChatMessages(): Promise<ChatMessage[]> {
		await this.ensureReady();
		const messages = await this.getMessages();
		return messages.flatMap((message) => {
			const flattened = fromUIMessage(message);
			return flattened ? [flattened] : [];
		});
	}

	async appendChatMessage(message: ChatMessage): Promise<ChatMessage> {
		if (message.role === "system" || !message.content.trim()) {
			throw new Error("Only non-empty user and assistant messages can be stored");
		}
		await this.ensureReady();
		await this.addMessages([toUIMessage(message)]);
		return message;
	}

	private legacyMigration?: Promise<void>;

	private async ensureReady(): Promise<void> {
		await this.lifecycle.start();
		await this.migrateLegacyMessages();
	}

	private migrateLegacyMessages(): Promise<void> {
		this.legacyMigration ??= this.performLegacyMigration();
		return this.legacyMigration;
	}

	private async performLegacyMigration(): Promise<void> {
		let rows: LegacyChatMessage[];
		try {
			rows = this.ctx.storage.sql
				.exec("SELECT id, role, content, created_at FROM chat_messages ORDER BY id ASC")
				.toArray() as unknown as LegacyChatMessage[];
		} catch {
			return;
		}
		if (rows.length === 0) return;
		await this.addMessages(rows.map((row) =>
			toUIMessage({ role: row.role, content: row.content }, `legacy-${row.id}`),
		));
		this.ctx.storage.sql.exec("DROP TABLE chat_messages");
	}

	private async streamChat(
		input: string | UIMessage[],
		chatId: string,
		signal?: AbortSignal,
	): Promise<Response> {
		await this.ensureReady();
		const encoder = new TextEncoder();
		const abort = new AbortController();
		let controller!: ReadableStreamDefaultController<Uint8Array>;
		let closed = false;
		let cancelled = false;
		let terminal: "done" | "error" | null = null;
		const abortFromRequest = () => abort.abort();

		const close = () => {
			if (closed || cancelled) return;
			closed = true;
			controller.close();
		};
		const send = (payload: unknown) => {
			if (closed || cancelled) return;
			controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
		};
		const stream = new ReadableStream<Uint8Array>({
			start(streamController) {
				controller = streamController;
			},
			cancel() {
				cancelled = true;
				abort.abort();
			},
		});

		if (signal?.aborted) abort.abort();
		else signal?.addEventListener("abort", abortFromRequest, { once: true });

		const callback: StreamCallback = {
			onStart() {},
			onEvent(json) {
				try {
					const event = JSON.parse(json) as { type?: unknown; delta?: unknown };
					if (event.type === "text-delta" && typeof event.delta === "string" && event.delta) {
						send({ type: "token", chunk: event.delta });
					}
				} catch {
					// Think has already validated the event; ignore a malformed chunk here.
				}
			},
			onDone() {
				terminal = "done";
			},
			onError(error) {
				terminal = "error";
				send({ type: "error", error });
			},
			onInterrupted() {
				terminal = "error";
				send({ type: "error", error: "The response was interrupted. Please try again." });
			},
		};

		const completion = (async () => {
			try {
				await this.chat(input, callback, { signal: abort.signal });
				if (terminal === "done") {
					const messages = await this.getMessages();
					const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
					const finalMessage: ChatMessage | null = lastAssistant
						? { role: "assistant", content: textFromUIMessage(lastAssistant) }
						: null;
					await this.env.D1.prepare("UPDATE chat_sessions SET updated_at = ? WHERE id = ?")
						.bind(new Date().toISOString(), chatId)
						.run()
						.catch(() => {});
					send({ type: "done", ...(finalMessage ? { message: finalMessage } : {}) });
				}
			} catch (error) {
				if (terminal !== "error") {
					send({ type: "error", error: error instanceof Error ? error.message : String(error) });
				}
			} finally {
				signal?.removeEventListener("abort", abortFromRequest);
				close();
			}
		})();
		this.ctx.waitUntil(completion);

		return new Response(stream, {
			headers: {
				"content-type": "text/event-stream; charset=utf-8",
				"cache-control": "no-cache",
				connection: "keep-alive",
			},
		});
	}
}
