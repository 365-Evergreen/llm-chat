import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { ChatInput, MessageList, SuggestedPrompts } from "../../components";
import { PageEditor } from "../../components/Library";
import type { AppShellContext } from "../../layouts/AppShell";
import styles from "./Home.module.css";

function titleFromChatOutput(content: string): string {
  const firstLine = content.split(/\r?\n/).find((line) => line.trim())?.trim() ?? "";
  const title = firstLine.replace(/^#+\s*/, "").replace(/[*_`]/g, "").trim();
  return (title || "Untitled page").slice(0, 200);
}

export default function Home() {
  const {
    messages,
    activeChatId,
    isLoading,
    isStreaming,
    sendMessage,
  } = useOutletContext<AppShellContext>();
  const [pageDraft, setPageDraft] = useState<{ title: string; content: string } | null>(null);
  const navigate = useNavigate();

  const createPageFromChat = (content: string) => {
    setPageDraft({ title: titleFromChatOutput(content), content });
  };

  const pageSaved = () => {
    setPageDraft(null);
    navigate("/library");
  };

  return (
    <>
      <main className={styles.chatContainer}>
        {isLoading && activeChatId && (
          <div className={styles.loadingBanner}>Loading chat history...</div>
        )}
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
      {pageDraft && (
        <PageEditor
          title={pageDraft.title}
          content={pageDraft.content}
          onClose={() => setPageDraft(null)}
          onSaved={pageSaved}
        />
      )}
    </>
  );
}
