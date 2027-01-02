import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { close as CloseIcon, external as ExternalIcon, file as PageIcon } from "../../icons";
import { api, errorMessage } from "../../api";
import type { NotebookPage, NotebookPageDetail } from "../../types";
import styles from "./Library.module.css";

interface LibraryProps {
	refreshKey?: number;
}

function formatDate(timestamp: string): string {
	const date = new Date(timestamp);
	return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function fileUrl(key: string): string {
	return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export function Library({ refreshKey = 0 }: LibraryProps) {
	const navigate = useNavigate();
	const [pages, setPages] = useState<NotebookPage[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [selected, setSelected] = useState<NotebookPage | null>(null);
	const [content, setContent] = useState<NotebookPageDetail["content"]>("");
	const [detailLoading, setDetailLoading] = useState(false);
	const [detailError, setDetailError] = useState<string | null>(null);

	const loadPages = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			setPages(await api<NotebookPage[]>("/api/pages"));
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadPages();
	}, [loadPages, refreshKey]);

	const openPage = async (page: NotebookPage) => {
		setSelected(page);
		setContent("");
		setDetailError(null);
		setDetailLoading(true);
		try {
			const detail = await api<NotebookPageDetail>(`/api/pages/${encodeURIComponent(page.id)}`);
			setSelected(detail);
			setContent(detail.content);
		} catch (err) {
			setDetailError(errorMessage(err));
		} finally {
			setDetailLoading(false);
		}
	};

	const closePage = () => {
		setSelected(null);
		setContent("");
		setDetailError(null);
	};

	const contentText = typeof content === "string" ? content : JSON.stringify(content, null, 2);

	return (
		<main className={styles.libraryPage}>
			<section className={styles.libraryHeader}>
				<div>
					<h2>Library</h2>
					<p>Private Markdown pages saved from your chats.</p>
				</div>
				<button type="button" className={styles.secondaryButton} onClick={() => void loadPages()} disabled={loading}>
					Refresh
				</button>
			</section>

			{error && <div className={styles.errorBanner} role="alert">{error}</div>}

			{loading ? (
				<div className={styles.emptyState}>Loading your pages...</div>
			) : (
				<div className={styles.tableWrapper}>
					<table className={styles.pageTable} aria-label="Notebook pages">
						<thead>
							<tr>
								<th>Title</th>
								<th>R2 key</th>
								<th>Updated</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							{pages.map((page) => (
								<tr key={page.id}>
									<td>
										<button type="button" className={styles.pageName} onClick={() => void openPage(page)}>
											<PageIcon size={18} />
											<span>{page.title}</span>
										</button>
									</td>
									<td><code>{page.key}</code></td>
									<td>{formatDate(page.updatedAt)}</td>
									<td>
									<button type="button" className={styles.rowAction} onClick={() => void openPage(page)}>Open</button>
									<button type="button" className={styles.rowAction} onClick={() => navigate(`/page-editor/${page.id}`)}>Edit</button>
								</td>
								</tr>
							))}
							{pages.length === 0 && (
								<tr>
									<td colSpan={4} className={styles.emptyCell}>
										No pages yet. Save an assistant response as a page to get started.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>
			)}

			{selected && (
				<div className={styles.backdrop} onClick={closePage}>
					<section
						className={styles.editorModal}
						role="dialog"
						aria-modal="true"
						aria-label={selected.title}
						onClick={(event) => event.stopPropagation()}
					>
						<header className={styles.editorHeader}>
							<div>
								<h3>{selected.title}</h3>
								<p>{selected.key}</p>
							</div>
							<button type="button" className={styles.iconButton} aria-label="Close page" onClick={closePage}>
								<CloseIcon />
							</button>
						</header>
						<div className={styles.pageMeta}>Markdown · {formatDate(selected.updatedAt)}</div>
						{detailLoading ? (
							<div className={styles.emptyState}>Opening page...</div>
						) : detailError ? (
							<div className={styles.errorBanner} role="alert">{detailError}</div>
						) : (
							<>
								<pre className={styles.pageContent}>{contentText || "This page is empty."}</pre>
								<a className={styles.downloadLink} href={fileUrl(selected.key)} target="_blank" rel="noreferrer">
									<ExternalIcon /> Download Markdown
								</a>
							</>
						)}
					</section>
				</div>
			)}
		</main>
	);
}
