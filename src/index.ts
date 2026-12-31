/**
 * LLM Chat Application
 *
 * A chat application using Cloudflare Workers AI with streaming responses (SSE),
 * D1 for session/source metadata, Durable Objects for chat history, and R2 for source files.
 *
 * @license MIT
 */
import { Env, ChatMessage } from "./types";
import {
	formatKnowledgeContext,
	indexSourceFile,
	listSourceFiles,
	retrieveKnowledge,
} from "./knowledge";
import {
	browseSources,
	createSourceDirectory,
	normalizeSourceDirectory,
	SourcePathError,
	storeSourceUpload,
} from "./sources";

export { ChatAgent } from "./chat-agent";

// Model ID for Workers AI model
// https://developers.cloudflare.com/workers-ai/models/
const MODEL_ID = "@cf/deepseek-ai/deepseek-v4.1-flash-1214";

// Default system prompt
const SYSTEM_PROMPT =
	"You are a helpful, friendly assistant. Provide concise and accurate responses.";

export default {
	/**
	 * Main request handler for the Worker
	 */
	async fetch(
		request: Request,
		env: Env,
	): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;

		// Handle static assets (frontend) — everything that's not an API route
		if (!path.startsWith("/api/")) {
			return env.ASSETS.fetch(request);
		}

		// ── API Routes ──────────────────────────────────────────────────────

		// POST /api/chat — streaming AI chat
		if (path === "/api/chat") {
			if (request.method !== "POST") {
				return jsonError("Method not allowed", 405);
			}
			return handleChatRequest(request, env);
		}

		// GET /api/sessions — list chat sessions from D1
		if (path === "/api/sessions" && request.method === "GET") {
			return handleListSessions(env);
		}

		// POST /api/sessions — create a new chat session
		if (path === "/api/sessions" && request.method === "POST") {
			return handleCreateSession(request, env);
		}

		// GET/POST /api/sessions/:id/messages — list or add messages
		const messagesMatch = path.match(/^\/api\/sessions\/([^/]+)\/messages$/);
		if (messagesMatch) {
			const sessionId = messagesMatch[1];
			if (request.method === "GET") {
				return handleListMessages(sessionId, env);
			}
			if (request.method === "POST") {
				return handleAddMessage(sessionId, request, env);
			}
			return jsonError("Method not allowed", 405);
		}

		// DELETE /api/sessions/:id — delete a session
		const sessionMatch = path.match(/^\/api\/sessions\/([^/]+)$/);
		if (sessionMatch && request.method === "DELETE") {
			return handleDeleteSession(sessionMatch[1], env);
		}

		// GET /api/sources/browse — list a folder's immediate files and subfolders
		if (path === "/api/sources/browse" && request.method === "GET") {
			return handleBrowseSources(url, env);
		}

		// POST /api/sources/directories — create a folder marker in R2
		if (path === "/api/sources/directories") {
			if (request.method !== "POST") return jsonError("Method not allowed", 405);
			return handleCreateDirectory(request, env);
		}

		// POST /api/sources/index — index a page of existing R2 objects
		if (path === "/api/sources/index") {
			if (request.method !== "POST") return jsonError("Method not allowed", 405);
			return handleIndexSources(request, env);
		}

		// GET /api/sources/search — search D1 and retrieve matching R2 documents
		if (path === "/api/sources/search" && request.method === "GET") {
			return handleSearchSources(url, env);
		}

		// POST /api/upload — upload a file to R2 and index text content
		if (path === "/api/upload") {
			if (request.method !== "POST") {
				return jsonError("Method not allowed", 405);
			}
			return handleUpload(request, env);
		}

		// GET /api/files — list indexed source-file metadata from D1
		if (path === "/api/files" && request.method === "GET") {
			return handleListFiles(env);
		}

		// GET /api/files/:key — download a file from R2
		const fileMatch = path.match(/^\/api\/files\/(.+)$/);
		if (fileMatch && request.method === "GET") {
			return handleGetFile(decodeURIComponent(fileMatch[1]), env);
		}

		// 404 for unmatched API routes
		return jsonError("Not found", 404);
	},
} satisfies ExportedHandler<Env>;

// ── Chat (Workers AI) ───────────────────────────────────────────────────────

async function handleChatRequest(
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const body = (await request.json()) as {
			chatId?: unknown;
			message?: unknown;
			messages?: unknown;
		};
		const chatId = typeof body.chatId === "string" && body.chatId ? body.chatId : "default";
		if (!/^[a-zA-Z0-9_-]{1,64}$/.test(chatId)) {
			return jsonError("Invalid chatId", 400);
		}
		const agent = env.ChatAgent.getByName(chatId);
		let history: ChatMessage[];

		if (typeof body.message === "string" && body.message.trim()) {
			await agent.appendMessage({ role: "user", content: body.message.trim() });
			history = await agent.getMessages();
		} else {
			const messages = parseMessages(body.messages);
			if (messages.length === 0) {
				return jsonError("message or messages are required", 400);
			}
			await agent.replaceMessages(messages);
			history = await agent.getMessages();
		}

		if (!history.some((message) => message.role === "user")) {
			return jsonError("A user message is required", 400);
		}
		await touchSession(chatId, env);
		let knowledgeContext = "";
		const latestUserMessage = [...history].reverse().find((message) => message.role === "user");
		if (latestUserMessage) {
			try {
				knowledgeContext = formatKnowledgeContext(
					await retrieveKnowledge(env, latestUserMessage.content),
				);
			} catch (error) {
				console.error("Error retrieving source knowledge:", error);
			}
		}
		const messages: ChatMessage[] = [
			{ role: "system", content: SYSTEM_PROMPT + knowledgeContext },
			...history.map(({ role, content }) => ({ role, content })),
		];
		const inputs = {
			messages,
			max_tokens: 1024,
			stream: true,
		} satisfies AiTextGenerationInput & { stream: true };

		const stream = (await env.AI.run<typeof MODEL_ID>(MODEL_ID, inputs)) as unknown as ReadableStream<Uint8Array>;
		const decoder = new TextDecoder();
		let raw = "";
		const persistentStream = stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				raw += decoder.decode(chunk, { stream: true });
				controller.enqueue(chunk);
			},
			async flush() {
				raw += decoder.decode();
				const content = extractAssistantText(raw);
				if (content) {
					await agent.appendMessage({ role: "assistant", content });
					await touchSession(chatId, env);
				}
			},
		}));

		return new Response(persistentStream, {
			headers: {
				"content-type": "text/event-stream; charset=utf-8",
				"cache-control": "no-cache",
				connection: "keep-alive",
			},
		});
	} catch (error) {
		console.error("Error processing chat request:", error);
		return jsonError("Failed to process request", 500);
	}
}

// ── Chat Sessions (D1) ──────────────────────────────────────────────────────

async function handleListSessions(env: Env): Promise<Response> {
	try {
		const { results } = await env.D1.prepare(
			"SELECT id, title, created_at, updated_at FROM chat_sessions ORDER BY updated_at DESC LIMIT 50",
		).all();
		return Response.json(results);
	} catch (error) {
		console.error("Error listing sessions:", error);
		return jsonError("Failed to list sessions", 500);
	}
}

async function handleCreateSession(
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const { title } = (await request.json()) as { title?: string };
		const id = crypto.randomUUID();
		const now = new Date().toISOString();

		await env.D1.prepare(
			"INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
		).bind(id, title || "New Chat", now, now).run();

		return Response.json({ id, title: title || "New Chat", created_at: now, updated_at: now }, { status: 201 });
	} catch (error) {
		console.error("Error creating session:", error);
		return jsonError("Failed to create session", 500);
	}
}

async function handleListMessages(
	sessionId: string,
	env: Env,
): Promise<Response> {
	try {
		const messages = await env.ChatAgent.getByName(sessionId).getMessages();
		return Response.json(messages);
	} catch (error) {
		console.error("Error listing messages:", error);
		return jsonError("Failed to list messages", 500);
	}
}

async function handleAddMessage(
	sessionId: string,
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const { role, content } = (await request.json()) as {
			role: "user" | "assistant";
			content: string;
		};

		if ((role !== "user" && role !== "assistant") || !content?.trim()) {
			return jsonError("Valid role and content are required", 400);
		}

		const message = await env.ChatAgent.getByName(sessionId).appendMessage({ role, content });
		await touchSession(sessionId, env);
		return Response.json(message, { status: 201 });
	} catch (error) {
		console.error("Error adding message:", error);
		return jsonError("Failed to add message", 500);
	}
}

async function handleDeleteSession(
	sessionId: string,
	env: Env,
): Promise<Response> {
	try {
		await env.ChatAgent.getByName(sessionId).clearMessages();
		await env.D1.prepare("DELETE FROM messages WHERE session_id = ?")
			.bind(sessionId)
			.run();
		await env.D1.prepare("DELETE FROM chat_sessions WHERE id = ?")
			.bind(sessionId)
			.run();
		return new Response(null, { status: 204 });
	} catch (error) {
		console.error("Error deleting session:", error);
		return jsonError("Failed to delete session", 500);
	}
}

// ── File Uploads (R2) ───────────────────────────────────────────────────────

async function handleUpload(request: Request, env: Env): Promise<Response> {
	try {
		const sourceFile = await storeSourceUpload(env, await request.formData());
		return Response.json({ ...sourceFile, indexed: sourceFile.status === "indexed" }, { status: 201 });
	} catch (error) {
		if (error instanceof SourcePathError) return jsonError(error.message, 400);
		console.error("Error uploading file:", error);
		return jsonError("Failed to upload file", 500);
	}
}

async function handleListFiles(env: Env): Promise<Response> {
	try {
		const files = await listSourceFiles(env);
		return Response.json(files.map((file) => ({
			id: file.id,
			key: file.r2_key,
			name: file.name,
			size: file.size,
			contentType: file.content_type,
			contentHash: file.content_hash,
			uploadedAt: file.created_at,
			status: file.status,
			indexedAt: file.indexed_at,
			indexingError: file.error,
		})));
	} catch (error) {
		console.error("Error listing files:", error);
		return jsonError("Failed to list files", 500);
	}
}

async function handleBrowseSources(url: URL, env: Env): Promise<Response> {
	try {
		return Response.json(await browseSources(env, url.searchParams.get("prefix") ?? ""), {
			headers: { "cache-control": "no-store" },
		});
	} catch (error) {
		if (error instanceof SourcePathError) return jsonError(error.message, 400);
		console.error("Error browsing source files:", error);
		return jsonError("Failed to browse source files", 500);
	}
}

async function handleCreateDirectory(request: Request, env: Env): Promise<Response> {
	try {
		const body = (await request.json().catch(() => ({}))) as {
			directory?: unknown;
			name?: unknown;
		};
		const path = await createSourceDirectory(env, body.directory, body.name);
		return Response.json({ path }, { status: 201 });
	} catch (error) {
		if (error instanceof SourcePathError) return jsonError(error.message, 400);
		console.error("Error creating source directory:", error);
		return jsonError("Failed to create directory", 500);
	}
}

async function handleIndexSources(request: Request, env: Env): Promise<Response> {
	try {
		const body = (await request.json().catch(() => ({}))) as {
			prefix?: unknown;
			cursor?: unknown;
		};
		const prefix = normalizeSourceDirectory(
			typeof body.prefix === "string" ? body.prefix : "uploads/",
		);
		const cursor = typeof body.cursor === "string" && body.cursor ? body.cursor : undefined;
		if (prefix.length > 512) return jsonError("prefix is too long", 400);

		const page = await env.R2.list({ prefix, cursor, limit: 100 });
		let indexed = 0;
		let skipped = 0;
		let unsupported = 0;
		const errors: Array<{ key: string; error: string }> = [];
		for (const object of page.objects) {
			if (object.key.endsWith("/")) {
				skipped++;
				continue;
			}
			const existing = await env.D1.prepare(
				"SELECT id, status FROM source_files WHERE r2_key = ?",
			).bind(object.key).first<{ id: string; status: string }>();
			if (existing && existing.status !== "error") {
				skipped++;
				continue;
			}
			if (existing) {
				await env.D1.prepare("DELETE FROM source_files WHERE id = ?")
					.bind(existing.id)
					.run();
			}
			try {
				const value = await env.R2.get(object.key);
				if (!value) continue;
				const bytes = new Uint8Array(await value.arrayBuffer());
				const file = await indexSourceFile(env, {
					key: object.key,
					name: value.customMetadata?.originalName ?? object.key.split("/").pop() ?? object.key,
					contentType: value.httpMetadata?.contentType ?? "application/octet-stream",
					bytes,
				});
				if (file.status === "indexed") indexed++;
				else unsupported++;
			} catch (error) {
				errors.push({
					key: object.key,
					error: error instanceof Error ? error.message : "Indexing failed",
				});
			}
		}
		return Response.json({
			indexed,
			skipped,
			unsupported,
			errors,
			nextCursor: page.truncated ? page.cursor ?? null : null,
		});
	} catch (error) {
		if (error instanceof SourcePathError) return jsonError(error.message, 400);
		console.error("Error indexing source files:", error);
		return jsonError("Failed to index source files", 500);
	}
}

async function handleSearchSources(url: URL, env: Env): Promise<Response> {
	const query = url.searchParams.get("q")?.trim() ?? "";
	if (!query) return jsonError("q is required", 400);
	try {
		return Response.json(await retrieveKnowledge(env, query), {
			headers: { "cache-control": "no-store" },
		});
	} catch (error) {
		console.error("Error searching source files:", error);
		return jsonError("Failed to search source files", 500);
	}
}

async function handleGetFile(key: string, env: Env): Promise<Response> {
	try {
		const obj = await env.R2.get(key);
		if (!obj) {
			return jsonError("File not found", 404);
		}
		return new Response(obj.body, {
			headers: {
				"content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
				"content-disposition": `inline; filename="${obj.customMetadata?.originalName ?? key}"`,
				"etag": obj.httpEtag,
			},
		});
	} catch (error) {
		console.error("Error getting file:", error);
		return jsonError("Failed to get file", 500);
	}
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function jsonError(message: string, status: number): Response {
	return Response.json({ error: message }, { status });
}

function parseMessages(value: unknown): ChatMessage[] {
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

async function touchSession(chatId: string, env: Env): Promise<void> {
	await env.D1.prepare("UPDATE chat_sessions SET updated_at = ? WHERE id = ?")
		.bind(new Date().toISOString(), chatId)
		.run();
}

function extractAssistantText(raw: string): string {
	let text = "";
	for (const event of raw.replace(/\r/g, "").split("\n\n")) {
		const data = event
			.split("\n")
			.filter((line) => line.startsWith("data:"))
			.map((line) => line.slice(5).trimStart())
			.join("\n");
		if (!data || data === "[DONE]") continue;
		try {
			const json = JSON.parse(data) as {
				response?: unknown;
				choices?: Array<{ delta?: { content?: unknown } }>;
			};
			const chunk = json.response ?? json.choices?.[0]?.delta?.content;
			if (typeof chunk === "string") text += chunk;
		} catch {
			// Ignore incomplete or malformed SSE events.
		}
	}
	return text;
}
