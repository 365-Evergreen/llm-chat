import { useCallback, useRef, useState } from "react";
import type { ChatMessage } from "../types";

const WELCOME_MESSAGE: ChatMessage = {
	role: "assistant",
	content:
		"Hello! I'm an LLM chat app powered by Cloudflare Workers AI. How can I help you today?",
};

interface UseChatReturn {
	messages: ChatMessage[];
	isStreaming: boolean;
	error: string | null;
	sendMessage: (content: string) => Promise<void>;
	clearChat: () => void;
}

/**
 * Hook for managing chat state and SSE streaming from the Workers AI backend.
 */
export function useChat(): UseChatReturn {
	const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
	const [isStreaming, setIsStreaming] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const abortRef = useRef<AbortController | null>(null);

	const sendMessage = useCallback(
		async (content: string) => {
			if (!content.trim() || isStreaming) return;

			setError(null);
			setIsStreaming(true);

			const userMessage: ChatMessage = { role: "user", content: content.trim() };
			const history = [...messages, userMessage];
			setMessages([...history, { role: "assistant", content: "" }]);

			abortRef.current = new AbortController();

			try {
				const response = await fetch("/api/chat", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						messages: history.filter((m) => m.content !== ""),
					}),
					signal: abortRef.current.signal,
				});

				if (!response.ok) {
					throw new Error(`HTTP ${response.status}`);
				}
				if (!response.body) {
					throw new Error("No response body");
				}

				const reader = response.body.getReader();
				const decoder = new TextDecoder();
				let buffer = "";
				let fullResponse = "";

				while (true) {
					const { done, value } = await reader.read();
					if (done) break;

					buffer += decoder.decode(value, { stream: true });
					const events = parseSSEBuffer(buffer);
					buffer = events.remainder;

					for (const data of events.events) {
						if (data === "[DONE]") continue;
						try {
							const json = JSON.parse(data);
							const chunk =
								json.response ?? json.choices?.[0]?.delta?.content ?? "";
							if (chunk) {
								fullResponse += chunk;
								setMessages((prev) => {
									const next = [...prev];
									next[next.length - 1] = {
										role: "assistant",
										content: fullResponse,
									};
									return next;
								});
							}
						} catch {
							// Skip malformed SSE data
						}
					}
				}

				// Flush any remaining content
				if (fullResponse) {
					setMessages((prev) => {
						const next = [...prev];
						next[next.length - 1] = {
							role: "assistant",
							content: fullResponse,
						};
						return next;
					});
				}
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				console.error("Chat error:", err);
				setError("Failed to get response. Please try again.");
				setMessages((prev) => prev.slice(0, -1)); // Remove empty assistant message
			} finally {
				setIsStreaming(false);
				abortRef.current = null;
			}
		},
		[messages, isStreaming],
	);

	const clearChat = useCallback(() => {
		abortRef.current?.abort();
		setMessages([WELCOME_MESSAGE]);
		setError(null);
	}, []);

	return { messages, isStreaming, error, sendMessage, clearChat };
}

function parseSSEBuffer(buffer: string): {
	events: string[];
	remainder: string;
} {
	const normalized = buffer.replace(/\r/g, "");
	const events: string[] = [];
	let remainder = normalized;
	let idx: number;

	while ((idx = remainder.indexOf("\n\n")) !== -1) {
		const rawEvent = remainder.slice(0, idx);
		remainder = remainder.slice(idx + 2);

		const dataLines: string[] = [];
		for (const line of rawEvent.split("\n")) {
			if (line.startsWith("data:")) {
				dataLines.push(line.slice(5).trimStart());
			}
		}
		if (dataLines.length > 0) {
			events.push(dataLines.join("\n"));
		}
	}

	return { events, remainder };
}
