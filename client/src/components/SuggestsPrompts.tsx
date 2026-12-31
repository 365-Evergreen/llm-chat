const suggestions = [
	"Summarise what changed in the approved docs this week",
	"Write a TypeScript program and run it offline",
	"Search the knowledge base for deployment runbooks",
];

/** Empty state shown before any conversation is open. */
export function SuggestedPrompts({ onPick }: { onPick: (seed: string) => void }) {
	return <main className="hero">
		<h1>Hi, try asking me to build something</h1>
		<div className="hero-actions">
			{suggestions.map(suggestion =>
				<button key={suggestion} type="button" className="chip" onClick={() => onPick(suggestion)}>
					{suggestion}
				</button>)}
		</div>
	</main>;
}
