import { useState } from "react";
import { useChat } from "../hooks/useChat";
import { MessageList } from "../components/MessageList";
import { ChatInput } from "../components/ChatInput";
import { TopBar } from "../components/TopBar";
import { KnowledgeSources } from "../components/KnowledgeSources";
import type { ChatMessage } from "../types";
import styles from "./AppShell.module.css";
const WELCOME_MESSAGE: ChatMessage = {
    role: "assistant",
    content: "Welcome to Paulibaby! Ask me anything to get started.",
};

export default function AppShell() {
    const [page, setPage] = useState<"chat" | "knowledge">("chat");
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
        <div className={styles.appShell}>
            <header className={styles.appHeader}>
                <div>
                    <h1>Paulibaby</h1>
                    <p>{page === "chat" ? "Chatbot" : "Knowledge sources"}</p>
                    <nav className={styles.appNav} aria-label="Main navigation">
                        <button type="button" className={page === "chat" ? "active" : ""} onClick={() => setPage("chat")}>Chat</button>
                        <button type="button" className={page === "knowledge" ? "active" : ""} onClick={() => setPage("knowledge")}>Knowledge sources</button>
                    </nav>
                </div>
                {page === "chat" && (
                    <div className={styles.chatControls}>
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
                )}
            </header>
            {page === "chat" && (
                <TopBar
                    title="Paulibaby"
                    drawerOpen={false}
                    onOpenDrawer={() => {}}
                />
            )}

            {page === "chat" ? (
                <main className={styles.chatContainer}>
                    {isLoading && <div className={styles.loadingBanner}>Loading chat history...</div>}
                    <MessageList messages={messages.length ? messages : [WELCOME_MESSAGE]} />
                    {error && <div className={styles.errorBanner}>{error}</div>}
                    <ChatInput
                        onSend={sendMessage}
                        disabled={isLoading || isStreaming || !activeChatId}
                    />
                </main>
            ) : (
                <KnowledgeSources />
            )}

            <footer className={styles.appFooter}>
                <span>Cloudflare Workers AI · Durable Objects · D1 · R2</span>
            </footer>
        </div>
    );
}
