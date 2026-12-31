

import styles from "./SuggestsPrompts.module.css";
import { useAgent } from "agents/react";
import type { ChatAgent } from "./server";

function NewProjectButton() {
  const agent = useAgent<ChatAgent>({ agent: "ChatAgent" });

  const onClick = async () => {
    await agent.ready; // wait for the WebSocket
    const { instanceId } = await agent.stub.scaffoldProject({
      projectId: "acme-site",
      repo: "cloudflare/templates",
    });
    console.log("started", instanceId);
  };

  return <button aria-label="Create a new project from starter" onClick={onClick}>New project from starter</button>;
}

const suggestions = [
	"Summarise what changed in the approved docs this week",
	"Write a TypeScript program and run it offline",
	"Search the knowledge base for deployment runbooks",
];

export { NewProjectButton };
export type { ChatAgent };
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
