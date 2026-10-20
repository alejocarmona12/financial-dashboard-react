import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import styles from "./ui.module.css";

interface BaseFieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
}

function FieldShell({ id, label, hint, error, required, children }: BaseFieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className={styles.required} aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} className={styles.error}>{error}</span>
      ) : (
        hint && <span id={`${id}-hint`} className={styles.hint}>{hint}</span>
      )}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: ReactNode) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

export function TextField({ label, hint, error, required, id, className, ...rest }: BaseFieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <input
        id={fieldId}
        required={required}
        // Evita que la rueda del mouse cambie un importe sin querer.
        onWheel={rest.type === "number" ? (event) => event.currentTarget.blur() : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${styles.control} ${error ? styles.controlInvalid : ""} ${className ?? ""}`}
        {...rest}
      />
    </FieldShell>
  );
}

export function SelectField({ label, hint, error, required, id, className, children, ...rest }: BaseFieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <select
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${styles.control} ${error ? styles.controlInvalid : ""} ${className ?? ""}`}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
}

export function TextAreaField({ label, hint, error, required, id, className, ...rest }: BaseFieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${styles.control} ${error ? styles.controlInvalid : ""} ${className ?? ""}`}
        {...rest}
      />
    </FieldShell>
  );
}
