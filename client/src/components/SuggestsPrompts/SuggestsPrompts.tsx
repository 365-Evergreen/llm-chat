

import styles from "./SuggestsPrompts.module.css";

const suggestions = [
	"Summarise what changed in the approved docs this week",
	"Write a TypeScript program and run it offline",
	"Search the knowledge base for deployment runbooks",
];

/** Empty state shown before any conversation is open. */
export function SuggestedPrompts({ onPick, disabled = false }: { onPick: (seed: string) => void; disabled?: boolean }) {
	return <main className={styles.hero}>
		<h1>Hi, try asking me to build something</h1>
		<div className={styles.heroActions}>
			{suggestions.map(suggestion =>
				<button key={suggestion} type="button" className={styles.chip} disabled={disabled} onClick={() => onPick(suggestion)}>
					{suggestion}
				</button>)}
		</div>
	</main>;
}
