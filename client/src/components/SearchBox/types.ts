interface SearchBoxProps {
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onSearch: () => void;
}

export type { SearchBoxProps };