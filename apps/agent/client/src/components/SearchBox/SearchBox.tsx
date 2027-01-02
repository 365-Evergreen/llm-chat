import type { SearchBoxProps } from "./types";
import styles from "./SearchBox.module.css";
export function SearchBox({ value, placeholder, onChange, onSearch }: SearchBoxProps) {
  return (
    <div className={styles.searchBox}>
      <input
        className={styles.input}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <button className={styles.button} type="button" onClick={onSearch}>
        Search
      </button>
    </div>
  );
}