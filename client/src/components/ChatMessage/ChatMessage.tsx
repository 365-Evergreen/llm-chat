import { useEffect, useState } from "react";
import { copy as CopyIcon } from "../../icons";
import type { ChatMessage } from "../../types";
import styles from "./ChatMessage.module.css";
interface ChatMessageProps {
	message: ChatMessage;
	onCreatePage?: (content: string) => void;
}

type CopyStatus = "idle" | "copied" | "error";

export function ChatMessageBubble({ message, onCreatePage }: ChatMessageProps) {
	const isUser = message.role === "user";
	const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");

	useEffect(() => {
		if (copyStatus === "idle") return;
		const timeout = window.setTimeout(() => setCopyStatus("idle"), 2000);
		return () => window.clearTimeout(timeout);
	}, [copyStatus]);

	async function copyResponse() {
		try {
			await navigator.clipboard.writeText(message.content);
			setCopyStatus("copied");
		} catch {
			setCopyStatus("error");
		}
	}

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
			{message.role === "assistant" && message.content && (
				<div className={styles.messageActions}>
					{onCreatePage && (
						<button
							type="button"
							className={styles.copyButton}
							onClick={() => onCreatePage(message.content)}
							title="Save response as a private Markdown page"
						>
							Save as page
						</button>
					)}
					<button
						type="button"
						className={`${styles.copyButton}${copyStatus === "error" ? ` ${styles.copyError}` : ""}`}
						onClick={() => void copyResponse()}
						title="Copy response"
						aria-label="Copy assistant response"
					>
						<CopyIcon />
						<span aria-live="polite">
							{copyStatus === "copied" ? "Copied" : copyStatus === "error" ? "Copy failed" : "Copy"}
						</span>
					</button>
				</div>
			)}
		</div>
	);
}
