import { useEffect, useRef } from "react";
import type { ChatMessage } from "../../types";
import { ChatMessageBubble } from "../ChatMessage";
import styles from "./MessageList.module.css";
interface MessageListProps {
	messages: ChatMessage[];
}

export function MessageList({ messages }: MessageListProps) {
	const bottomRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages]);

	return (
		<div className={styles.messageList}>
			{messages.map((msg, i) => (
				<ChatMessageBubble key={i} message={msg} />
			))}
			<div ref={bottomRef} />
		</div>
	);
}
