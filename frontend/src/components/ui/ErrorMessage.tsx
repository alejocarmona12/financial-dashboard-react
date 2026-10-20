import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./ui.module.css";

export default function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <div className={styles.alert} role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
