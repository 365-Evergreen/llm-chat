const MAX_CHAT_TITLE_LENGTH = 80;

function truncateTitle(value: string): string {
	const normalized = value.replace(/\s+/g, " ").trim();
	if (!normalized) return "";
	if (normalized.length <= MAX_CHAT_TITLE_LENGTH) return normalized;

	const candidate = normalized.slice(0, MAX_CHAT_TITLE_LENGTH);
	const lastSpace = candidate.lastIndexOf(" ");
	const shortened = lastSpace >= 40 ? candidate.slice(0, lastSpace) : candidate;
	return shortened.replace(/[\s,;:.!?]+$/g, "");
}

export function chatTitleFromPrompt(prompt: string): string {
	const normalized = prompt.replace(/\s+/g, " ").trim();
	const sentenceEnd = normalized.search(/[.!?](?:\s|$)/);
	const summary = sentenceEnd >= 0 ? normalized.slice(0, sentenceEnd + 1) : normalized;
	return truncateTitle(summary) || "Untitled chat";
}

export function normalizeChatTitle(title: string, prompt: string): string {
	const normalized = title
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^["']|["']$/g, "")
		.trim();
	const fallback = chatTitleFromPrompt(prompt);
	if (!normalized || /^(new chat|untitled chat)$/i.test(normalized)) return fallback;
	return truncateTitle(normalized) || fallback;
}
