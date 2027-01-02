import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../../api";
import { SearchBox } from "../../components/SearchBox/SearchBox";
import styles from "./SearchResults.module.css";

interface SourceMatch {
  fileId: string;
  r2Key: string;
  name: string;
  chunkIndex: number;
  excerpt: string;
}

function fileUrl(key: string): string {
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export default function SearchResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q")?.trim() ?? "";
  const [value, setValue] = useState(query);
  const [matches, setMatches] = useState<SourceMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(query);
    if (!query) {
      setMatches([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setMatches([]);
    setLoading(true);
    setError(null);

    const search = async () => {
      try {
        const result = await api<{ matches: SourceMatch[] }>(
          `/api/sources/search?q=${encodeURIComponent(query)}`,
        );
        if (!cancelled) setMatches(result.matches);
      } catch (err) {
        if (!cancelled) {
          setMatches([]);
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void search();
    return () => {
      cancelled = true;
    };
  }, [query]);

  const onSearch = () => {
    const nextQuery = value.trim();
    setSearchParams(nextQuery ? { q: nextQuery } : {});
  };

  return (
    <main className={styles.searchPage}>
      <header className={styles.header}>
        <div>
          <h1>Search</h1>
          <p>Search your indexed knowledge sources.</p>
        </div>
      </header>
      <SearchBox
        value={value}
        placeholder="Search knowledge..."
        onChange={setValue}
        onSearch={onSearch}
      />
      {loading && <p className={styles.status}>Searching...</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!loading && !error && query && matches.length === 0 && (
        <p className={styles.status}>No matching sources found.</p>
      )}
      <ul className={styles.results}>
        {matches.map((match) => (
          <li key={`${match.fileId}-${match.chunkIndex}`} className={styles.result}>
            <h2>{match.name}</h2>
            <p>{match.excerpt}</p>
            <div className={styles.resultMeta}>
              <code>{match.r2Key}</code>
              <a href={fileUrl(match.r2Key)} target="_blank" rel="noreferrer">
                Open source
              </a>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
