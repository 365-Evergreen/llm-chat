import { PanelIcon } from "../icons";
interface TopBarProps {
	title: string;
	drawerOpen: boolean;
	error?: string;
	onOpenDrawer: () => void;
}

/** Main-area header: drawer restore, current view title, global errors. */
export function TopBar({ title, drawerOpen, error, onOpenDrawer }: TopBarProps) {
	return <header className="topbar">
		{!drawerOpen && <button type="button" className="icon-button" title="Show sidebar"
			aria-label="Show sidebar" onClick={onOpenDrawer}><PanelIcon /></button>}
		<span className="topbar-title">{title}</span>
		{error && <p role="alert" className="error topbar-error">{error}</p>}
	</header>;
}
