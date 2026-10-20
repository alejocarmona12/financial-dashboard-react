import { useId, type ReactNode } from "react";
import { Paperclip } from "lucide-react";
import styles from "./ui.module.css";

interface FileFieldProps {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  accept?: string;
  placeholder?: string;
  /** Contenido extra debajo del campo (por ejemplo, "Ver PDF actual"). */
  hint?: ReactNode;
  error?: string;
}

export default function FileField({ label, file, onChange, accept = ".pdf,application/pdf", placeholder = "Seleccionar PDF", hint, error }: FileFieldProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <span className={styles.label} id={`${id}-label`}>{label}</span>
      <label className={styles.fileInput} htmlFor={id}>
        <Paperclip size={16} aria-hidden="true" />
        <span className={styles.fileName}>{file ? file.name : placeholder}</span>
        <input id={id} type="file" accept={accept} aria-labelledby={`${id}-label`} onChange={(event) => onChange(event.target.files?.[0] ?? null)} />
      </label>
      {error ? <span className={styles.error}>{error}</span> : hint && <span className={styles.hint}>{hint}</span>}
    </div>
  );
}
