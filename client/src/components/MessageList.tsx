import { useEffect, useRef } from "react";
import type { ChatMessage } from "../types";
import { ChatMessageBubble } from "./ChatMessage";

interface MessageListProps {
	messages: ChatMessage[];
}

export function MessageList({ messages }: MessageListProps) {
	const bottomRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages]);

	return (
		<div className="message-list">
			{messages.map((msg, i) => (
				<ChatMessageBubble key={i} message={msg} />
			))}
			<div ref={bottomRef} />
		</div>
	);
}
