/**
 * LLM Chat Application
 *
 * A chat application using Cloudflare Workers AI with streaming responses (SSE),
 * D1 for session/source metadata, Durable Objects for chat history, and R2 for source files.
 *
 * @license MIT
 */
import { Env } from "./types";
import {
	AgentTaskError,
	getAgentTask,
	getAgentTaskParameters,
	listAgentTasks,
	runAgentTask,
} from "./agent-tasks";
import {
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
import {
	createPage,
	pageIdentityFromRequest,
	getPage,
	getPageRecordByKey,
	listPages,
	updatePage,
	PageError,
} from "./pages";
import { isNotebookKey } from "./notebook";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
export { ChatAgent } from "./chat-agent";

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

		// GET /api/tasks — list agent task records from D1
		if (path === "/api/tasks") {
			if (request.method !== "GET") return jsonError("Method not allowed", 405);
			return handleListAgentTasks(env);
		}

		// POST /api/tasks/:id/run — collect params and start the task's workflow
		const taskRunMatch = path.match(/^\/api\/tasks\/([^/]+)\/run$/);
		if (taskRunMatch) {
			if (request.method !== "POST") return jsonError("Method not allowed", 405);
			return handleRunAgentTask(decodeURIComponent(taskRunMatch[1]), request, env);
		}

		// GET /api/tasks/:id — get a task and its workflow parameter form
		const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
		if (taskMatch) {
			if (request.method !== "GET") return jsonError("Method not allowed", 405);
			return handleGetAgentTask(decodeURIComponent(taskMatch[1]), env);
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

		// GET/POST /api/pages — list or create private notebook pages
		if (path === "/api/pages") {
			if (request.method === "GET") return handleListPages(request, env);
			if (request.method === "POST") return handleCreatePage(request, env);
			return jsonError("Method not allowed", 405);
		}

		// GET/PUT/PATCH /api/pages/:id — read or update a page owned by the current creator
		const pageMatch = path.match(/^\/api\/pages\/([^/]+)$/);
		if (pageMatch) {
			const id = decodeURIComponent(pageMatch[1]);
			if (request.method === "GET") return handleGetPage(request, id, env);
			if (request.method === "PUT" || request.method === "PATCH") {
				return handleUpdatePage(request, id, env);
			}
			return jsonError("Method not allowed", 405);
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
			return handleGetFile(request, decodeURIComponent(fileMatch[1]), env);
		}

		// 404 for unmatched API routes
		return jsonError("Not found", 404);
	},
} satisfies ExportedHandler<Env>;

// ── Chat (Think) ────────────────────────────────────────────────────────────

async function handleChatRequest(
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const body = (await request.clone().json()) as { chatId?: unknown };
		const chatId = typeof body.chatId === "string" && body.chatId ? body.chatId : "default";
		if (!/^[a-zA-Z0-9_-]{1,64}$/.test(chatId)) {
			return jsonError("Invalid chatId", 400);
		}
		await touchSession(chatId, env);
		return await env.ChatAgent.getByName(chatId).fetch(request);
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
		const body = (await request.json().catch(() => ({}))) as { initialPrompt?: unknown };
		const initialPrompt = typeof body.initialPrompt === "string" ? body.initialPrompt.trim() : "";
		if (!initialPrompt) return jsonError("initialPrompt is required", 400);

		const id = crypto.randomUUID();
		const now = new Date().toISOString();
		const title = await env.ChatAgent.getByName(id).generateChatTitle(initialPrompt);

		await env.D1.prepare(
			"INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
		).bind(id, title, now, now).run();

		return Response.json({ id, title, created_at: now, updated_at: now }, { status: 201 });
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
		const messages = await env.ChatAgent.getByName(sessionId).getChatMessages();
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

		const message = await env.ChatAgent.getByName(sessionId).appendChatMessage({ role, content });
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

// ── Private notebook pages (D1 + R2) ───────────────────────────────────────────────────────

async function handleListPages(request: Request, env: Env): Promise<Response> {
	try {
		return Response.json(await listPages(env, request), {
			headers: { "cache-control": "private, no-store" },
		});
	} catch (error) {
		return pageError(error, "Failed to list notebook pages");
	}
}

async function handleCreatePage(request: Request, env: Env): Promise<Response> {
	try {
		const body = (await request.json().catch(() => null)) as { title?: unknown; content?: unknown; format?: unknown } | null;
		if (!body) throw new PageError("Invalid JSON body");
		return Response.json(await createPage(env, request, body), {
			status: 201,
			headers: { "cache-control": "private, no-store" },
		});
	} catch (error) {
		return pageError(error, "Failed to create notebook page");
	}
}

async function handleGetPage(request: Request, id: string, env: Env): Promise<Response> {
	try {
		return Response.json(await getPage(env, request, id), {
			headers: { "cache-control": "private, no-store" },
		});
	} catch (error) {
		return pageError(error, "Failed to load notebook page");
	}
}

async function handleUpdatePage(request: Request, id: string, env: Env): Promise<Response> {
	try {
		const body = (await request.json().catch(() => null)) as {
			title?: unknown;
			content?: unknown;
			format?: unknown;
		} | null;
		if (!body) throw new PageError("Invalid JSON body");
		return Response.json(await updatePage(env, request, id, body), {
			headers: { "cache-control": "private, no-store" },
		});
	} catch (error) {
		return pageError(error, "Failed to update notebook page");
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
			if (isNotebookKey(object.key)) {
				skipped++;
				continue;
			}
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

async function handleGetFile(request: Request, key: string, env: Env): Promise<Response> {
	try {
		const notebookPage = isNotebookKey(key);
		if (notebookPage) {
			const identity = pageIdentityFromRequest(request);
			await getPageRecordByKey(env, identity, key);
		}
		const obj = await env.R2.get(key);
		if (!obj) return jsonError("File not found", 404);
		return new Response(obj.body, {
			headers: {
				"content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
				"content-disposition": `inline; filename="${obj.customMetadata?.originalName ?? key}"`,
				"etag": obj.httpEtag,
				...(notebookPage ? { "cache-control": "private, no-store" } : {}),
			},
		});
	} catch (error) {
		if (error instanceof PageError) return jsonError(error.message, error.status);
		console.error("Error getting file:", error);
		return jsonError("Failed to get file", 500);
	}
}

// ── Agent tasks (D1 + Workflows) ────────────────────────────────────────────

async function handleListAgentTasks(env: Env): Promise<Response> {
	try {
		return Response.json(await listAgentTasks(env), {
			headers: { "cache-control": "no-store" },
		});
	} catch (error) {
		return agentTaskError(error, "Failed to list agent tasks");
	}
}

async function handleGetAgentTask(id: string, env: Env): Promise<Response> {
	try {
		const task = await getAgentTask(env, id);
		return Response.json(
			{ task, parameters: getAgentTaskParameters(task) },
			{ headers: { "cache-control": "no-store" } },
		);
	} catch (error) {
		return agentTaskError(error, "Failed to load agent task");
	}
}

async function handleRunAgentTask(
	id: string,
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const task = await getAgentTask(env, id);
		const body = (await request.json().catch(() => null)) as { params?: unknown } | null;
		if (!body || typeof body !== "object") {
			throw new AgentTaskError("Invalid JSON body");
		}
		return Response.json(await runAgentTask(env, task, body.params), { status: 202 });
	} catch (error) {
		return agentTaskError(error, "Failed to run agent task");
	}
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function pageError(error: unknown, fallback: string): Response {
	if (error instanceof PageError) return jsonError(error.message, error.status);
	console.error(fallback, error);
	return jsonError(fallback, 500);
}

function agentTaskError(error: unknown, fallback: string): Response {
	if (error instanceof AgentTaskError) return jsonError(error.message, error.status);
	console.error(fallback, error);
	return jsonError(fallback, 500);
}

function jsonError(message: string, status: number): Response {
	return Response.json({ error: message }, { status });
}

async function touchSession(chatId: string, env: Env): Promise<void> {
	await env.D1.prepare("UPDATE chat_sessions SET updated_at = ? WHERE id = ?")
		.bind(new Date().toISOString(), chatId)
		.run();
}
// - Workflows

export { ScaffoldReactProjectWorkflow } from "./workflows/scaffold-react-project";
export { ScaffoldSPFxWebPartWorkflow } from "./workflows/scaffold-spfx-web-part";
export { ScaffoldSPFxExtensionWorkflow } from "./workflows/scaffold-spfx-extension";