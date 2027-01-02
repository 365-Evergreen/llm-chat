import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  close as CloseIcon,
  files as DocsIcon,
  external as ExternalIcon,
  file as PageIcon,
  plus as PlusIcon,
} from "../../icons";
import type {
  SourceBrowseResult,
  SourceFile,
  SourceIndexResult,
} from "../../types";
import styles from "./KnowledgeSources.module.css";

const MAX_PREVIEW_CHARS = 100_000;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error ?? `HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function fileType(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : "File";
}

function fileUrl(key: string): string {
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function isTextFile(file: SourceFile): boolean {
  return (
    /^(text\/|application\/(json|xml|javascript|ecmascript|x-sh|x-typescript))/.test(
      file.contentType,
    ) ||
    /\.(md|markdown|txt|rst|ts|tsx|js|jsx|mjs|cjs|json|ya?ml|toml|sql|css|html?|xml|py|rs|go|java|c|cpp|h|sh)$/i.test(
      file.name,
    )
  );
}

function folderRelativePath(file: File, mode: "here" | "new"): string {
  const path = file.webkitRelativePath || file.name;
  if (mode === "new") return path;
  const parts = path.split("/").filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join("/") : file.name;
}

function updateBrowserUrl(path: string) {
  const url = new URL(window.location.href);
  if (path) url.searchParams.set("prefix", path);
  else url.searchParams.delete("prefix");
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

export function KnowledgeSources() {
  const [initialPrefix] = useState(
    () => new URLSearchParams(window.location.search).get("prefix") ?? "",
  );
  const [prefix, setPrefix] = useState(initialPrefix);
  const [browse, setBrowse] = useState<SourceBrowseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderMode, setFolderMode] = useState<"here" | "new">("here");
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<SourceFile | null>(null);
  const [documentText, setDocumentText] = useState("");
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [documentTruncated, setDocumentTruncated] = useState(false);

  const loadDirectory = useCallback(async (path: string, index = false) => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      if (index) {
        setIndexing(true);
        let cursor: string | undefined;
        let indexed = 0;
        let skipped = 0;
        let unsupported = 0;
        const errors: Array<{ key: string; error: string }> = [];
        do {
          const result = await api<SourceIndexResult>("/api/sources/index", {
            method: "POST",
            body: JSON.stringify({ prefix: path, cursor }),
          });
          indexed += result.indexed;
          skipped += result.skipped;
          unsupported += result.unsupported;
          errors.push(...result.errors);
          cursor = result.nextCursor ?? undefined;
        } while (cursor);
        setNotice(
          `Indexing complete: ${indexed} indexed, ${skipped} skipped, ${unsupported} unsupported.`,
        );
        if (errors.length)
          setError(`${errors.length} file(s) could not be indexed.`);
      }
      const result = await api<SourceBrowseResult>(
        `/api/sources/browse?prefix=${encodeURIComponent(path)}`,
      );
      setBrowse(result);
      setPrefix(result.prefix);
      updateBrowserUrl(result.prefix);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setIndexing(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory(initialPrefix);
  }, [loadDirectory, initialPrefix]);

  const createFolder = async (event: FormEvent) => {
    event.preventDefault();
    const name = folderName.trim();
    if (!name || uploading) return;
    try {
      await api<{ path: string }>("/api/sources/directories", {
        method: "POST",
        body: JSON.stringify({ directory: prefix, name }),
      });
      setFolderName("");
      setShowFolderForm(false);
      await loadDirectory(prefix);
      setNotice(`Created ${name}/.`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const uploadFiles = async (files: File[], folder: boolean) => {
    if (!files.length || uploading) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    let unsupported = 0;
    try {
      for (const file of files) {
        const directory = folder && folderMode === "new" ? "" : prefix;
        const relativePath = folder
          ? folderRelativePath(file, folderMode)
          : file.name;
        const form = new FormData();
        form.append("directory", directory);
        form.append("relativePath", relativePath);
        form.append("file", file, file.name);
        const response = await fetch("/api/upload", {
          method: "POST",
          body: form,
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(body?.error ?? `Upload failed (${response.status})`);
        }
        const result = (await response.json()) as SourceFile;
        if (result.status === "unsupported") unsupported++;
        if (result.status === "error") {
          throw new Error(
            result.indexingError ?? `Could not index ${file.name}`,
          );
        }
      }
      const destination = folder && folderMode === "new" ? "" : prefix;
      await loadDirectory(destination);
      setNotice(
        `Uploaded ${files.length} file(s). ${unsupported ? `${unsupported} file(s) were stored but not indexed.` : "Indexing complete."}`,
      );
    } catch (err) {
      const message = errorMessage(err);
      await loadDirectory(prefix);
      setError(message);
    } finally {
      setUploading(false);
    }
  };

  const openDocument = async (file: SourceFile) => {
    setSelectedFile(file);
    setDocumentText("");
    setDocumentError(null);
    setDocumentTruncated(false);
    setDocumentLoading(false);
    if (!isTextFile(file)) return;
    setDocumentLoading(true);
    try {
      const response = await fetch(fileUrl(file.key));
      if (!response.ok)
        throw new Error(`Could not open document (${response.status})`);
      const text = await response.text();
      setDocumentText(text.slice(0, MAX_PREVIEW_CHARS));
      setDocumentTruncated(text.length > MAX_PREVIEW_CHARS);
    } catch (err) {
      setDocumentError(errorMessage(err));
    } finally {
      setDocumentLoading(false);
    }
  };

  const segments = prefix.split("/").filter(Boolean);
  const isEmpty = browse && !browse.directories.length && !browse.files.length;

  return (
    <main className={styles.knowledgePage}>
      <section className={styles.knowledgeHeader}>
        <div>
          <h2>File explorer</h2>
          <p>Browse folders and open source documents.</p>
        </div>
        <div className={styles.knowledgeActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowFolderForm(true)}
            disabled={uploading || indexing}
          >
            <PlusIcon /> New folder
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || indexing}
          >
            Upload files
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => folderInputRef.current?.click()}
            disabled={uploading || indexing}
          >
            Upload folder
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void loadDirectory(prefix, true)}
            disabled={uploading || indexing || loading}
          >
            {indexing ? "Indexing..." : "Index folder"}
          </button>
        </div>
      </section>

      <div className={styles.knowledgeToolbar}>
        <nav className={styles.breadcrumbs} aria-label="Folder breadcrumbs">
          <button type="button" onClick={() => void loadDirectory("")}>
            Files
          </button>
          {segments.map((segment, index) => (
            <span key={`${segment}-${index}`}>
              <span className={styles.breadcrumbSeparator}>/</span>
              <button
                type="button"
                onClick={() =>
                  void loadDirectory(
                    `${segments.slice(0, index + 1).join("/")}/`,
                  )
                }
              >
                {segment}
              </button>
            </span>
          ))}
        </nav>
        <label className={styles.folderMode}>
          Folder destination
          <select
            value={folderMode}
            onChange={(event) =>
              setFolderMode(event.target.value as "here" | "new")
            }
            disabled={uploading}
          >
            <option value="here">Into current folder</option>
            <option value="new">New top-level folder</option>
          </select>
        </label>
      </div>

      {showFolderForm && (
        <form
          className={styles.newFolderForm}
          onSubmit={(event) => void createFolder(event)}
        >
          <input
            autoFocus
            value={folderName}
            onChange={(event) => setFolderName(event.target.value)}
            placeholder="Folder name"
            aria-label="New folder name"
          />
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={!folderName.trim() || uploading}
          >
            Create
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowFolderForm(false)}
          >
            Cancel
          </button>
        </form>
      )}

      {notice && <div className={styles.successBanner}>{notice}</div>}
      {error && <div className={styles.errorBanner}>{error}</div>}

      {loading ? (
        <div className={styles.emptyState}>Loading folder...</div>
      ) : browse ? (
        <div className={styles.tableWrapper}>
          <table className={styles.fileTable} aria-label="Folder contents">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Size</th>
                <th>Status</th>
                <th>Uploaded</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {browse.directories.map((directory) => (
                <tr key={directory.path}>
                  <td>
                    <button
                      type="button"
                      className={styles.nameButton}
                      title={directory.path}
                      onClick={() => void loadDirectory(directory.path)}
                    >
                      <DocsIcon size={18} />
                      <span>{directory.name}/</span>
                    </button>
                  </td>
                  <td>Folder</td>
                  <td>—</td>
                  <td>—</td>
                  <td>—</td>
                  <td>
                    <button
                      type="button"
                      className={styles.rowAction}
                      aria-label={`Open folder ${directory.name}`}
                      onClick={() => void loadDirectory(directory.path)}
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
              {browse.files.map((file) => (
                <tr key={file.key}>
                  <td>
                    <button
                      type="button"
                      className={styles.nameButton}
                      title={file.key}
                      onClick={() => void openDocument(file)}
                    >
                      <PageIcon size={18} />
                      <span>{file.name}</span>
                    </button>
                  </td>
                  <td>{fileType(file.name)}</td>
                  <td>{formatBytes(file.size)}</td>
                  <td>
                    <span className={styles.status} data-status={file.status}>
                      {file.status}
                    </span>
                  </td>
                  <td>{formatDate(file.uploadedAt)}</td>
                  <td>
                    <button
                      type="button"
                      className={styles.rowAction}
                      aria-label={`Preview ${file.name}`}
                      onClick={() => void openDocument(file)}
                    >
                      Preview
                    </button>
                  </td>
                </tr>
              ))}
              {isEmpty && (
                <tr>
                  <td colSpan={6} className={styles.emptyCell}>
                    This folder is empty. Create a folder or upload files.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void uploadFiles(files, false);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void uploadFiles(files, true);
        }}
      />

      {selectedFile && (
        <div
          className={styles.documentModalBackdrop}
          onClick={() => setSelectedFile(null)}
        >
          <section
            className={styles.documentModal}
            role="dialog"
            aria-modal="true"
            aria-label={selectedFile.name}
            onClick={(event) => event.stopPropagation()}
          >
            <header className={styles.documentModalHeader}>
              <div>
                <h3>{selectedFile.name}</h3>
                <p>{selectedFile.key}</p>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Close document"
                onClick={() => setSelectedFile(null)}
              >
                <CloseIcon />
              </button>
            </header>
            <div className={styles.documentMeta}>
              {formatBytes(selectedFile.size)} · {selectedFile.status}
            </div>
            {documentLoading ? (
              <div className={styles.emptyState}>Opening document...</div>
            ) : documentError ? (
              <div className={styles.errorBanner}>{documentError}</div>
            ) : isTextFile(selectedFile) ? (
              <pre className={styles.documentPreview}>
                {documentText || "This document is empty."}
              </pre>
            ) : (
              <div className={styles.emptyState}>
                Preview is unavailable for this file type.
              </div>
            )}
            {documentTruncated && (
              <p className={styles.documentTruncated}>
                Preview truncated to {MAX_PREVIEW_CHARS.toLocaleString()}{" "}
                characters.
              </p>
            )}
            <a
              className={styles.documentOpen}
              href={fileUrl(selectedFile.key)}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalIcon /> Open original
            </a>
          </section>
        </div>
      )}
    </main>
  );
}
