import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, ChatSession } from "../types";

interface StreamPayload {
	type?: "token" | "done" | "error";
	chunk?: unknown;
	message?: ChatMessage;
	response?: unknown;
	choices?: Array<{ delta?: { content?: unknown } }>;
	error?: unknown;
}

async function responseError(response: Response): Promise<Error> {
	const body = (await response.json().catch(() => null)) as { error?: string } | null;
	return new Error(body?.error ?? `HTTP ${response.status}`);
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, {
		...init,
		headers: { "Content-Type": "application/json", ...init?.headers },
	});
	if (!response.ok) throw await responseError(response);
	if (response.status === 204) return undefined as T;
	return (await response.json()) as T;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "Something went wrong";
}

function parseSSEBuffer(buffer: string): { events: string[]; remainder: string } {
	const parts = buffer.split(/\r?\n\r?\n/);
	const remainder = parts.pop() ?? "";
	const events = parts.flatMap((rawEvent): string[] => {
		const data = rawEvent
			.split(/\r?\n/)
			.filter((line) => line.startsWith("data:"))
			.map((line) => line.slice(5).trim())
			.join("\n");
		return data && data !== "[DONE]" ? [data] : [];
	});
	return { events, remainder };
}

export function useChat() {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [sessions, setSessions] = useState<ChatSession[]>([]);
	const [activeChatId, setActiveChatId] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isStreaming, setIsStreaming] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const activeChatRef = useRef<string | null>(null);
	const selectionRef = useRef(0);
	const streamRef = useRef<AbortController | null>(null);
	const streamingRef = useRef(false);
	const initializedRef = useRef(false);

	const selectChat = useCallback(async (chatId: string) => {
		const selection = ++selectionRef.current;
		streamRef.current?.abort();
		streamingRef.current = false;
		setIsStreaming(false);
		activeChatRef.current = chatId;
		setActiveChatId(chatId);
		setIsLoading(true);
		setError(null);
		setMessages([]);
		try {
			const history = await api<ChatMessage[]>(
				`/api/sessions/${encodeURIComponent(chatId)}/messages`,
			);
			if (selectionRef.current === selection) setMessages(history);
		} catch (err) {
			if (selectionRef.current === selection) setError(errorMessage(err));
		} finally {
			if (selectionRef.current === selection) setIsLoading(false);
		}
	}, []);

	const createSession = useCallback(async (initialPrompt: string) => {
		const chat = await api<ChatSession>("/api/sessions", {
			method: "POST",
			body: JSON.stringify({ initialPrompt }),
		});
		setSessions((current) => [chat, ...current]);
		return chat;
	}, []);

	const createChat = useCallback(() => {
		selectionRef.current += 1;
		streamRef.current?.abort();
		streamRef.current = null;
		streamingRef.current = false;
		activeChatRef.current = null;
		setActiveChatId(null);
		setMessages([]);
		setIsLoading(false);
		setIsStreaming(false);
		setError(null);
	}, []);

	const ensureChat = useCallback(async (initialPrompt: string) => {
		const existing = activeChatRef.current;
		if (existing) return existing;
		const chat = await createSession(initialPrompt);
		activeChatRef.current = chat.id;
		setActiveChatId(chat.id);
		setMessages([]);
		return chat.id;
	}, [createSession]);

	const initialize = useCallback(async () => {
		setIsLoading(true);
		try {
			const items = await api<ChatSession[]>("/api/sessions");
			setSessions(items);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		if (initializedRef.current) return;
		initializedRef.current = true;
		void initialize();
	}, [initialize]);

	const sendMessage = useCallback(async (content: string) => {
		const trimmed = content.trim();
		if (!trimmed || streamingRef.current) return;

		const controller = new AbortController();
		streamRef.current = controller;
		streamingRef.current = true;
		setIsStreaming(true);
		setError(null);
		let chatId = activeChatRef.current;

		try {
			if (!chatId) chatId = await ensureChat(trimmed);
			if (controller.signal.aborted || activeChatRef.current !== chatId) return;
			setMessages((current) => [
				...current,
				{ role: "user", content: trimmed },
				{ role: "assistant", content: "" },
			]);

			const response = await fetch("/api/chat", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ chatId, message: trimmed }),
				signal: controller.signal,
			});
			if (!response.ok) throw await responseError(response);
			if (!response.body) throw new Error("No response stream");

			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			let assistantContent = "";
			const updateAssistant = (content: string) => {
				if (activeChatRef.current !== chatId) return;
				setMessages((current) => {
					const next = [...current];
					const last = next[next.length - 1];
					if (last?.role !== "assistant") return current;
					next[next.length - 1] = { ...last, content };
					return next;
				});
			};
			const handleEvent = (data: string) => {
				let event: StreamPayload;
				try {
					event = JSON.parse(data) as StreamPayload;
				} catch {
					return;
				}
				if (event.type === "error" || typeof event.error === "string") {
					throw new Error(typeof event.error === "string" ? event.error : "Chat stream failed");
				}
				if (event.type === "done" && event.message) {
					assistantContent = event.message.content;
					updateAssistant(assistantContent);
					return;
				}
				const deltaContent = event.choices?.[0]?.delta?.content;
				const chunk =
					event.type === "token" && typeof event.chunk === "string"
						? event.chunk
						: typeof event.response === "string"
							? event.response
							: typeof deltaContent === "string"
								? deltaContent
								: "";
				if (chunk) {
					assistantContent += chunk;
					updateAssistant(assistantContent);
				}
			};

			while (true) {
				const { value, done } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const parsed = parseSSEBuffer(buffer);
				buffer = parsed.remainder;
				parsed.events.forEach(handleEvent);
			}
			buffer += decoder.decode();
			if (buffer.trim()) {
				const parsed = parseSSEBuffer(`${buffer}\n\n`);
				parsed.events.forEach(handleEvent);
			}
		} catch (err) {
			if (err instanceof DOMException && err.name === "AbortError") return;
			if (activeChatRef.current === chatId) {
				setError(errorMessage(err));
				setMessages((current) => {
					const last = current[current.length - 1];
					if (last?.role === "assistant" && !last.content) return current.slice(0, -1);
					return current;
				});
			}
		} finally {
			if (streamRef.current === controller) {
				streamRef.current = null;
				streamingRef.current = false;
				setIsStreaming(false);
			}
		}
	}, [ensureChat]);

	return {
		messages,
		sessions,
		activeChatId,
		isLoading,
		isStreaming,
		error,
		sendMessage,
		selectChat,
		createChat,
	};
}
