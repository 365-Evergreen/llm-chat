/**
 * LLM Chat Application
 *
 * A chat application using Cloudflare Workers AI with streaming responses (SSE),
 * D1 for chat history persistence, and R2 for file uploads.
 *
 * @license MIT
 */
import { Env, ChatMessage } from "./types";

// Model ID for Workers AI model
// https://developers.cloudflare.com/workers-ai/models/
const MODEL_ID = "@cf/meta/llama-3.1-8b-instruct-fp8";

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
		ctx: ExecutionContext,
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

		// POST /api/upload — upload a file to R2
		if (path === "/api/upload") {
			if (request.method !== "POST") {
				return jsonError("Method not allowed", 405);
			}
			return handleUpload(request, env);
		}

		// GET /api/files — list files in R2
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
		const { messages = [] } = (await request.json()) as {
			messages: ChatMessage[];
		};

		if (!messages.some((msg) => msg.role === "system")) {
			messages.unshift({ role: "system", content: SYSTEM_PROMPT });
		}

		const inputs = {
			messages,
			max_tokens: 1024,
			stream: true,
		} satisfies AiTextGenerationInput & { stream: true };

		const stream = await env.AI.run<typeof MODEL_ID>(MODEL_ID, inputs);

		return new Response(stream, {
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
		const { results } = await env.D1.prepare(
			"SELECT id, role, content, created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC",
		).bind(sessionId).all();
		return Response.json(results);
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

		if (!role || !content) {
			return jsonError(" role and content are required", 400);
		}

		const result = await env.D1.prepare(
			"INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)",
		).bind(sessionId, role, content).run();

		// Update session timestamp
		await env.D1.prepare(
			"UPDATE chat_sessions SET updated_at = ? WHERE id = ?",
		).bind(new Date().toISOString(), sessionId).run();

		return Response.json({ id: result.meta.last_row_id, role, content }, { status: 201 });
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
		const formData = await request.formData();
		const file = formData.get("file") as File | null;

		if (!file) {
			return jsonError("No file provided", 400);
		}

		const key = `uploads/${crypto.randomUUID()}-${file.name}`;
		const buffer = await file.arrayBuffer();

		await env.R2.put(key, buffer, {
			httpMetadata: { contentType: file.type || "application/octet-stream" },
			customMetadata: { originalName: file.name },
		});

		return Response.json(
			{
				key,
				name: file.name,
				size: file.size,
				contentType: file.type,
				uploadedAt: new Date().toISOString(),
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("Error uploading file:", error);
		return jsonError("Failed to upload file", 500);
	}
}

async function handleListFiles(env: Env): Promise<Response> {
	try {
		const list = await env.R2.list({ prefix: "uploads/" });
		const files = await Promise.all(
			list.objects.map(async (obj) => {
				const metadata = await env.R2.head(obj.key);
				return {
					key: obj.key,
					name: metadata?.customMetadata?.originalName ?? obj.key.split("/").pop(),
					size: obj.size,
					contentType: metadata?.httpMetadata?.contentType,
					uploadedAt: obj.uploaded,
				};
			}),
		);
		return Response.json(files);
	} catch (error) {
		console.error("Error listing files:", error);
		return jsonError("Failed to list files", 500);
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
