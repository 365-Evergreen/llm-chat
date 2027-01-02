import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Drawer, TopBar, type View } from "../components";
import { useChat } from "../hooks/useChat";
import styles from "./AppShell.module.css";

export type AppShellContext = ReturnType<typeof useChat>;

const pageTitles: Record<View, string> = {
  chat: "New chat",
  workflow: "Workflows",
  library: "Library",
  search: "Search",
  knowledge: "File explorer",
  "page-editor": "Page Editor",
};

function viewFromPath(pathname: string): View {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/workflow") return "workflow";
  if (path === "/library") return "library";
  if (path === "/search") return "search";
  if (path === "/knowledge") return "knowledge";
  if (path === "/page-editor" || path.startsWith("/page-editor/")) return "page-editor";
  return "chat";
}

export default function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const location = useLocation();
  const navigate = useNavigate();
  const chat = useChat();
  const view = viewFromPath(location.pathname);
  const activeChat = chat.sessions.find((session) => session.id === chat.activeChatId);
  const topTitle = view === "chat" ? activeChat?.title ?? "New chat" : pageTitles[view];

  const closeOnMobile = () => {
    if (window.innerWidth <= 700) setDrawerOpen(false);
  };

  const openChat = (id: string) => {
    void chat.selectChat(id);
    navigate("/");
    closeOnMobile();
  };

  const newChat = () => {
    chat.createChat();
    navigate("/");
    closeOnMobile();
  };

  return (
    <div className={styles.shell}>
      <Drawer
        open={drawerOpen}
        view={view}
        chats={chat.sessions}
        activeChat={chat.activeChatId}
        loading={chat.isLoading}
        onToggle={() => setDrawerOpen(false)}
        onNewChat={newChat}
        onOpenChat={openChat}
        onNavigate={closeOnMobile}
      />
      {drawerOpen && (
        <button
          type="button"
          className={styles.drawerBackdrop}
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <div className={styles.main}>
        <TopBar
          title={topTitle}
          drawerOpen={drawerOpen}
          error={chat.error ?? undefined}
          onOpenDrawer={() => setDrawerOpen(true)}
        />
        <Outlet context={chat} />
      </div>
    </div>
  );
}
