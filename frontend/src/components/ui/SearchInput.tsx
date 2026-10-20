import { Search, X } from "lucide-react";
import styles from "./ui.module.css";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}

export default function SearchInput({ value, onChange, placeholder = "Buscar…", label = "Buscar" }: SearchInputProps) {
  return (
    <div className={styles.search}>
      <Search size={16} className={styles.searchIcon} aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        className={`${styles.control} ${styles.searchInput}`}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button type="button" className={styles.searchClear} onClick={() => onChange("")} aria-label="Limpiar búsqueda">
          <X size={15} />
        </button>
      )}
    </div>
  );
}
