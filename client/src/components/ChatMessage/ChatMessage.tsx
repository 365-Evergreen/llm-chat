import type { ChatMessage } from "../../types";
import styles from "./ChatMessage.module.css";
interface ChatMessageProps {
	message: ChatMessage;
}

export function ChatMessageBubble({ message }: ChatMessageProps) {
	const isUser = message.role === "user";

	return (
		<div className={`${styles.message} ${isUser ? styles.user : styles.assistant}`}>
			<span className={styles.role}>{isUser ? "You" : "Assistant"}</span>
			<div className={styles.text}>
				{message.content ? (
					<p>{message.content}</p>
				) : (
					<span className={styles.typingDots} aria-label="Assistant is thinking">
						<span />
						<span />
						<span />
					</span>
				)}
			</div>
		</div>
	);
}
