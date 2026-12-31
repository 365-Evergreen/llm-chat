import {Plus, Speech, FileText, Search, Settings, Layout, Trash2, Send, StopCircle, Shield, File, Copy, X, ArrowLeft, ExternalLink, Code} from "lucide-react";

interface IconProps { size?: number }

function svg(path: React.ReactNode, size = 16, filled = false) {
	return function Icon({ size: s = size }: IconProps) {
		return <svg width={s} height={s} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"}
			stroke={filled ? "none" : "currentColor"} strokeWidth="1.8" strokeLinecap="round"
			strokeLinejoin="round" aria-hidden="true">{path}</svg>;
	};
}

export const plus = Plus;
export const chat = Speech;
export const files = FileText;
export const search = Search;
export const settings = Settings;
export const layout = Layout;
export const trash = Trash2;
export const send = Send;
export const stop = StopCircle;
export const shield = Shield;
export const file = File;
export const copy = Copy;
export const close = X;
export const arrowLeft = ArrowLeft;
export const external = ExternalLink;
export const code = Code;
