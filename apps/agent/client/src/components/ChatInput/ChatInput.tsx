import { useState, useCallback } from "react";
import { send as SendIcon } from "../../icons";
import styles from "./ChatInput.module.css";
interface ChatInputProps {
	onSend: (message: string) => void;
	disabled: boolean;
	chatLabel?: string;
}

export function ChatInput({ onSend, disabled, chatLabel = "new" }: ChatInputProps) {
	const [value, setValue] = useState("");

	const handleSend = useCallback(() => {
		const trimmed = value.trim();
		if (!trimmed || disabled) return;
		onSend(trimmed);
		setValue("");
	}, [value, disabled, onSend]);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent) => {
			if (event.key === "Enter" && !event.shiftKey) {
				event.preventDefault();
				handleSend();
			}
		},
		[handleSend],
	);

	const handleInput = useCallback((event: React.ChangeEvent<HTMLTextAreaElement>) => {
		setValue(event.target.value);
	}, []);

	return (
		<form className={styles.composerCard} onSubmit={(event) => { event.preventDefault(); handleSend(); }}>
			<textarea
				value={value}
				onChange={handleInput}
				onKeyDown={handleKeyDown}
				placeholder="Ask Paulibaby..."
				rows={2}
				disabled={disabled}
				autoFocus
			/>
			<div className={styles.composerBar}>
				<span className={styles.composerMeta}>{chatLabel === "new" ? "New conversation" : `conversation ${chatLabel.slice(0, 8)}`}</span>
				<div className={styles.composerActions}>
					<button type="submit" className={`${styles.iconButton} ${styles.send}`} disabled={disabled || !value.trim()} title="Send" aria-label="Send"><SendIcon /></button>
				</div>
			</div>
		</form>
	);
}
