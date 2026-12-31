import { useState } from "react";
import type { FormEvent } from "react";
import { close as CloseIcon } from "../../icons";
import { api, errorMessage } from "../../api";
import type { NotebookPageDetail } from "../../types";
import styles from "./Library.module.css";

interface PageEditorProps {
	title: string;
	content: string;
	onClose: () => void;
	onSaved: (page: NotebookPageDetail) => void;
}

export function PageEditor({ title: initialTitle, content: initialContent, onClose, onSaved }: PageEditorProps) {
	const [title, setTitle] = useState(initialTitle);
	const [content, setContent] = useState(initialContent);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const savePage = async (event: FormEvent) => {
		event.preventDefault();
		if (saving || !title.trim() || !content.trim()) return;
		setSaving(true);
		setError(null);
		try {
			const page = await api<NotebookPageDetail>("/api/pages", {
				method: "POST",
				body: JSON.stringify({ title, content }),
			});
			onSaved(page);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.backdrop} onClick={() => { if (!saving) onClose(); }}>
			<section
				className={styles.editorModal}
				role="dialog"
				aria-modal="true"
				aria-label="Save chat as a page"
				onClick={(event) => event.stopPropagation()}
			>
				<header className={styles.editorHeader}>
					<div>
						<h3>Save as a page</h3>
						<p>Store this response as Markdown in your private notebook.</p>
					</div>
					<button type="button" className={styles.iconButton} aria-label="Close page editor" onClick={onClose} disabled={saving}>
						<CloseIcon />
					</button>
				</header>
				<form className={styles.editorForm} onSubmit={(event) => void savePage(event)}>
					<label className={styles.field}>
						<span>Page title</span>
						<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} />
					</label>
					<label className={styles.field}>
						<span>Markdown content</span>
						<textarea value={content} onChange={(event) => setContent(event.target.value)} required rows={16} />
					</label>
					{error && <div className={styles.errorBanner} role="alert">{error}</div>}
					<div className={styles.editorActions}>
						<button type="button" className={styles.secondaryButton} onClick={onClose} disabled={saving}>Cancel</button>
						<button type="submit" className={styles.primaryButton} disabled={saving || !title.trim() || !content.trim()}>
							{saving ? "Saving..." : "Save page"}
						</button>
					</div>
				</form>
			</section>
		</div>
	);
}
