import { useChat } from "./hooks/useChat";
import { MessageList } from "./components/MessageList";
import { ChatInput } from "./components/ChatInput";

export default function App() {
	const { messages, isStreaming, error, sendMessage, clearChat } = useChat();

	return (
		<div className="app">
			<header className="app-header">
				<div>
					<h1>Cloudflare AI Chat</h1>
					<p>Powered by Workers AI · React · Vite</p>
				</div>
				<button onClick={clearChat} className="clear-button">
					New Chat
				</button>
			</header>

			<main className="chat-container">
				<MessageList messages={messages} />
				{error && <div className="error-banner">{error}</div>}
				<ChatInput onSend={sendMessage} disabled={isStreaming} />
			</main>

			<footer className="app-footer">
				<span>Cloudflare Workers AI · D1 · R2</span>
			</footer>
		</div>
	);
}
