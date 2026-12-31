import { useState } from "react";
import { useChat } from "../hooks/useChat";
import { MessageList } from "../components";
import { ChatInput } from "../components";
import { TopBar } from "../components";
import { KnowledgeSources } from "../components";
import { Drawer, type View } from "../components";
import type { ChatMessage } from "../types";
import { SuggestedPrompts } from "../components";
import styles from "./AppShell.module.css";

const WELCOME_MESSAGE: ChatMessage = {
	role: "assistant",
	content: "Welcome to Paulibaby! Ask me anything to get started.",
};

export default function AppShell() {
	const [page, setPage] = useState<View>("chat");
	const [drawerOpen, setDrawerOpen] = useState(true);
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
	const activeChat = sessions.find((session) => session.id === activeChatId);
	const topTitle = page === "chat" ? activeChat?.title ?? "New chat" : "Knowledge sources";

	const closeOnMobile = () => {
		if (window.innerWidth <= 700) setDrawerOpen(false);
	};
	const openChat = (id: string) => {
		setPage("chat");
		void selectChat(id);
		closeOnMobile();
	};
	const newChat = () => {
		setPage("chat");
		void createChat();
		closeOnMobile();
	};
	const navigate = (view: View) => {
		setPage(view);
		closeOnMobile();
	};

	return (
		<div className={styles.shell}>
			<Drawer
				open={drawerOpen}
				view={page}
				chats={sessions}
				activeChat={activeChatId}
				loading={isLoading}
				onToggle={() => setDrawerOpen(false)}
				onNewChat={newChat}
				onOpenChat={openChat}
				onNavigate={navigate}
			/>
			{drawerOpen && (
				<button type="button" className={styles.drawerBackdrop} aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />
			)}
			<div className={styles.main}>
				<TopBar
					title={topTitle}
					drawerOpen={drawerOpen}
					error={error ?? undefined}
					onOpenDrawer={() => setDrawerOpen(true)}
				/>
				{page === "chat" ? (
					<main className={styles.chatContainer}>
						{isLoading && <div className={styles.loadingBanner}>Loading chat history...</div>}
						<MessageList messages={messages.length ? messages : [WELCOME_MESSAGE]} />
						<ChatInput
							onSend={sendMessage}
							disabled={isLoading || isStreaming || !activeChatId}
							chatLabel={activeChatId ?? "new"}
						/>
                        <SuggestedPrompts onPick={sendMessage} />
					</main>
				) : (
					<KnowledgeSources />
				)}
			</div>
		</div>
	);
}
