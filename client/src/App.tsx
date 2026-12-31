import { useChat } from "./hooks/useChat";
import { MessageList } from "./components/MessageList";
import { ChatInput } from "./components/ChatInput";
import { TopBar } from "./components/TopBar";
import type { ChatMessage } from "./types";

const WELCOME_MESSAGE: ChatMessage = {
	role: "assistant",
	content: "Welcome to Paulibaby! Ask me anything to get started.",
};

export default function App() {
	const {
		messages,
		sessions,
		activeChatId,
		isLoading,
		isStreaming,
		error,
		sendMessage,
		selectChat,
		createChat,
	} = useChat();

	return (
		<div className="app">
			<header className="app-header">
				<div>
					<h1>Paulibaby</h1>
					<p>Chatbot</p>
				</div>
				<div className="chat-controls">
					<select
						aria-label="Chat history"
						value={activeChatId ?? ""}
						onChange={(event) => void selectChat(event.target.value)}
						disabled={isLoading || isStreaming || sessions.length === 0}
					>
						{sessions.map((session) => (
							<option key={session.id} value={session.id}>
								{session.title === "New Chat"
									? `New Chat (${session.id.slice(0, 8)})`
									: session.title}
							</option>
						))}
					</select>
					<button
						onClick={() => void createChat()}
						className="clear-button"
						disabled={isLoading || isStreaming}
					>
						New Chat
					</button>
				</div>
			</header>
			<TopBar
				title="Paulibaby"
				drawerOpen={false}
			
				onOpenDrawer={() => {}}
			/>

			<main className="chat-container">
				{isLoading && <div className="loading-banner">Loading chat history...</div>}
				<MessageList messages={messages.length ? messages : [WELCOME_MESSAGE]} />
				{error && <div className="error-banner">{error}</div>}
				<ChatInput
					onSend={sendMessage}
					disabled={isLoading || isStreaming || !activeChatId}
				/>
			</main>

			<footer className="app-footer">
				<span>Cloudflare Workers AI · Durable Objects · D1 · R2</span>
			</footer>
		</div>
	);
}
