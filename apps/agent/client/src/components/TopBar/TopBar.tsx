import { layout as PanelIcon } from "../../icons";
import styles from "./TopBar.module.css";
interface TopBarProps {
  title: string;
  drawerOpen: boolean;
  error?: string;
  onOpenDrawer: () => void;
}

/** Main-area header: drawer restore, current view title, global errors. */
export function TopBar({
  title,
  drawerOpen,
  error,
  onOpenDrawer,
}: TopBarProps) {
  return (
    <header className={styles.topbar}>
      {!drawerOpen && (
        <button
          type="button"
          className="icon-button"
          title="Show sidebar"
          aria-label="Show sidebar"
          onClick={onOpenDrawer}
        >
          <PanelIcon />
        </button>
      )}
      <span className={styles.topbarTitle}>{title}</span>
      {error && (
        <p role="alert" className={`${styles.error} ${styles.topbarError}`}>
          {error}
        </p>
      )}
    </header>
  );
}
