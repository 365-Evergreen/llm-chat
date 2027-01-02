import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  PageEditor as RichTextEditor,
  type EditorContent,
} from "@e365agent/page-editor";
import { api, errorMessage } from "../api";
import type { NotebookPageDetail, NotebookPageFormat } from "../types";
import styles from "./PageEditor.module.css";

export default function PageEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState<NotebookPageDetail | null>(null);
  const [title, setTitle] = useState("");
  const [markdownContent, setMarkdownContent] = useState("");
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!id) {
      setPage(null);
      setTitle("");
      setMarkdownContent("");
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError(null);
    api<NotebookPageDetail>(`/api/pages/${encodeURIComponent(id)}`)
      .then((detail) => {
        if (cancelled) return;
        setPage(detail);
        setTitle(detail.title);
        setMarkdownContent(typeof detail.content === "string" ? detail.content : "");
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const savePage = async (
    content: EditorContent,
    format: NotebookPageFormat = "json",
  ) => {
    if (!title.trim()) {
      setError("Page title is required");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await api<NotebookPageDetail>(
        id ? `/api/pages/${encodeURIComponent(id)}` : "/api/pages",
        {
          method: id ? "PUT" : "POST",
          body: JSON.stringify({ title, content, format }),
        },
      );
      setPage(saved);
      setTitle(saved.title);
      if (typeof saved.content === "string") setMarkdownContent(saved.content);
      if (!id) {
        navigate(`/page-editor/${saved.id}`, { replace: true });
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <main className={styles.page}><p>Loading page...</p></main>;
  }

  const isMarkdown = page?.format === "markdown";

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{id ? "Edit page" : "New page"}</h1>
          <p>
            {isMarkdown
              ? "Edit this existing Markdown page."
              : "Rich-text content is stored in the Worker's R2 bucket."}
          </p>
        </div>
        <button type="button" onClick={() => navigate("/library")}>
          Back to library
        </button>
      </header>
      <label className={styles.titleField}>
        <span>Page title</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          required
        />
      </label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {isMarkdown ? (
        <div className={styles.markdownEditor}>
          <textarea
            aria-label="Markdown content"
            rows={18}
            value={markdownContent}
            onChange={(event) => setMarkdownContent(event.target.value)}
          />
          <button
            type="button"
            disabled={saving || !markdownContent.trim()}
            onClick={() => void savePage(markdownContent, "markdown")}
          >
            {saving ? "Saving..." : "Save page"}
          </button>
        </div>
      ) : (
        <RichTextEditor
          key={page?.id ?? "new"}
          content={page?.content}
          onSave={savePage}
          saving={saving}
        />
      )}
    </main>
  );
}
