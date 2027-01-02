import { useEffect, useState } from "react";
import { useChat } from "../hooks/useChat";
import { MessageList } from "../components";
import { ChatInput } from "../components";
import { TopBar } from "../components";
import { KnowledgeSources } from "../components";
import { Drawer, type View } from "../components";
import { SuggestedPrompts } from "../components";
import { Tasks } from "../components/Tasks";
import { Library, PageEditor } from "../components";
import styles from "./AppShell.module.css";

function titleFromChatOutput(content: string): string {
  const firstLine = content.split(/\r?\n/).find((line) => line.trim())?.trim() ?? "";
  const title = firstLine.replace(/^#+\s*/, "").replace(/[*_`]/g, "").trim();
  return (title || "Untitled page").slice(0, 200);
}

function viewFromPath(pathname: string): View {
  if (pathname === "/knowledge") return "knowledge";
  if (pathname === "/workflow") return "workflow";
  if (pathname === "/library") return "library";
  return "chat";
}

function pathForView(view: View): string {
  if (view === "knowledge") return "/knowledge";
  if (view === "workflow") return "/workflow";
  if (view === "library") return "/library";
  return "/";
}

export default function AppShell() {
  const [page, setPage] = useState<View>(() => viewFromPath(window.location.pathname));
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [pageDraft, setPageDraft] = useState<{ title: string; content: string } | null>(null);
  const [libraryRefreshKey, setLibraryRefreshKey] = useState(0);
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
  const topTitle = page === "chat"
    ? activeChat?.title ?? "New chat"
    : page === "knowledge"
      ? "File explorer"
      : page === "library"
        ? "Library"
        : "Tasks";

  useEffect(() => {
    const handlePopState = () => setPage(viewFromPath(window.location.pathname));
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const closeOnMobile = () => {
    if (window.innerWidth <= 700) setDrawerOpen(false);
  };
  const showView = (view: View) => {
    setPage(view);
    window.history.pushState({}, "", pathForView(view));
  };
  const openChat = (id: string) => {
    showView("chat");
    void selectChat(id);
    closeOnMobile();
  };
  const newChat = () => {
    showView("chat");
    void createChat();
    closeOnMobile();
  };
  const navigate = (view: View) => {
    showView(view);
    closeOnMobile();
  };
  const createPageFromChat = (content: string) => {
    setPageDraft({ title: titleFromChatOutput(content), content });
  };
  const pageSaved = () => {
    setPageDraft(null);
    setLibraryRefreshKey((current) => current + 1);
    showView("library");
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
            {isLoading && activeChatId && <div className={styles.loadingBanner}>Loading chat history...</div>}
            {messages.length > 0 ? (
              <MessageList messages={messages} onCreatePage={createPageFromChat} />
            ) : (
              <SuggestedPrompts onPick={sendMessage} disabled={isLoading || isStreaming} />
            )}
            <ChatInput
              onSend={sendMessage}
              disabled={isLoading || isStreaming}
              chatLabel={activeChatId ?? "new"}
            />
          </main>
        ) : page === "knowledge" ? (
          <KnowledgeSources />
        ) : page === "library" ? (
          <Library refreshKey={libraryRefreshKey} />
        ) : (
          <Tasks />
        )}
      </div>
      {pageDraft && (
        <PageEditor
          title={pageDraft.title}
          content={pageDraft.content}
          onClose={() => setPageDraft(null)}
          onSaved={pageSaved}
        />
      )}
    </div>
  );
}
