import type { ChatMessage } from "../types";

interface ChatMessageProps {
	message: ChatMessage;
}

export function ChatMessageBubble({ message }: ChatMessageProps) {
	const isUser = message.role === "user";

	return (
		<div className={`message ${isUser ? "user-message" : "assistant-message"}`}>
			<div className="message-avatar">{isUser ? "You" : "AI"}</div>
			<div className="message-content">
				{ message.content ? (
					<p>{message.content}</p>
				) : (
					<span className="typing-dots">
						<span />
						<span />
						<span />
					</span>
				)}
			</div>
		</div>
	);
}
