import styles from "./Drawer.module.css";
import {
  settings as Settings,
  bookOpen as BookOpen,
  chat as ChatIcon,
  workflow as WorkflowIcon,
  layout as PanelIcon,
  plus as PlusIcon,
  library as Library,
  search as SearchIcon,
  pencil as PageEditorIcon
} from "../../icons";
import type { ChatSession } from "../../types";
import { NavLink } from "react-router-dom";

export type View = "chat" | "workflow" | "library" | "knowledge" | "search" | "page-editor";

interface DrawerProps {
  open: boolean;
  view: View;
  chats: ChatSession[];
  activeChat: string | null;
  loading: boolean;
  onToggle: () => void;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onNavigate: (view: View) => void;
}

function relativeTime(timestamp: string): string {
  const time = Date.parse(timestamp);
  if (Number.isNaN(time)) return "";
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(time).toLocaleDateString();
}

function navButton(
  view: View,
  current: View,
  label: string,
  icon: React.ReactNode,
  to: string,
  onNavigate: (view: View) => void,
) {
  return (
    <NavLink
      to={to}
      end
      className={`${styles.navItem}${view === current ? ` ${styles.active}` : ""}`}
      onClick={() => onNavigate(view)}
    >
      {icon}
      <span>{label}</span>
    </NavLink>
  );
}

export function Drawer({
  open,
  view,
  chats,
  activeChat,
  loading,
  onToggle,
  onNewChat,
  onOpenChat,
  onNavigate,
}: DrawerProps) {
  return (
    <aside
      className={`${styles.drawer}${open ? "" : ` ${styles.closed}`}`}
      aria-label="Chat navigation"
      aria-hidden={!open}
    >
      <div className={styles.drawerHead}>
        <span className={styles.brand}>Paulibaby</span>
        <button
          type="button"
          className={styles.iconButton}
          title="Hide sidebar"
          aria-label="Hide sidebar"
          onClick={onToggle}
        >
          <PanelIcon />
        </button>
      </div>
      <div className={styles.drawerBody}>
        <button
          type="button"
          className={styles.newChat}
          onClick={onNewChat}
          disabled={loading}
        >
          <span className={styles.newChatIcon}>
            <PlusIcon />
          </span>
          New chat
        </button>
        <nav className={styles.drawerNav} aria-label="Views">

          {navButton("workflow", view, "Workflows", <WorkflowIcon />, "/workflow", onNavigate)}
          {navButton("library", view, "Library", <Library />, "/library", onNavigate)}
          {navButton("page-editor", view, "Page Editor", <PageEditorIcon />, "/page-editor", onNavigate)}
          {navButton("search", view, "Search", <SearchIcon />, "/search", onNavigate)}
          {navButton("knowledge", view, "Knowledge", <BookOpen />, "/knowledge", onNavigate)}
          {navButton("chat", view, "Chats", <ChatIcon />, "/", onNavigate)}
        </nav>
        <div className={styles.drawerSection}>
          <span className={styles.sectionLabel}>Recent</span>
          <ul className={styles.chatList}>
            {chats.map((chat) => (
              <li key={chat.id}>
                <button
                  type="button"
                  className={`${styles.chatItem}${view === "chat" && chat.id === activeChat ? ` ${styles.active}` : ""}`}
                  onClick={() => onOpenChat(chat.id)}
                  title={chat.title}
                >
                  <span className={styles.chatTitle}>{chat.title}</span>
                  <span className={styles.chatTime}>
                    {relativeTime(chat.updated_at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {loading && (
            <p className={styles.drawerEmpty}>Loading conversations...</p>
          )}
          {!loading && chats.length === 0 && (
            <p className={styles.drawerEmpty}>No conversations yet.</p>
          )}
        </div>
      </div>
      <div className={styles.drawerFoot}>
        <span className={styles.avatar} aria-hidden="true">
          P
        </span>
        <div className={styles.footId}>
          <p>Paulibaby</p>
          <Settings />
        </div>
      </div>
    </aside>
  );
}
