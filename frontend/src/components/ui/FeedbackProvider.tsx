import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import Button from "./Button";
import Modal from "./Modal";
import { FeedbackContext, type ConfirmInput, type FeedbackApi, type ToastInput } from "./feedbackContext";
import styles from "./ui.module.css";

interface ToastItem extends ToastInput {
  id: number;
}

interface PendingConfirm extends ConfirmInput {
  resolve: (value: boolean) => void;
}

const ICONS = {
  success: <CheckCircle2 size={18} />,
  error: <AlertCircle size={18} />,
  info: <Info size={18} />,
};

export default function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((toast: ToastInput) => {
    const id = nextId.current++;
    setToasts((items) => [...items.slice(-3), { ...toast, id }]);
    // Los errores quedan más tiempo en pantalla para que se puedan leer.
    window.setTimeout(() => dismiss(id), toast.type === "error" ? 8000 : 4500);
  }, [dismiss]);

  const confirm = useCallback((options: ConfirmInput) =>
    new Promise<boolean>((resolve) => {
      setPending({ ...options, resolve });
    }), []);

  const close = (value: boolean) => {
    pending?.resolve(value);
    setPending(null);
  };

  const api = useMemo<FeedbackApi>(() => ({ notify, confirm }), [notify, confirm]);

  return (
    <FeedbackContext.Provider value={api}>
      {children}

      <div className={styles.toasts} role="region" aria-label="Avisos" aria-live="polite">
        {toasts.map((toast) => {
          const type = toast.type ?? "info";
          return (
            <div key={toast.id} className={`${styles.toast} ${styles[`toast-${type}`]}`} role={type === "error" ? "alert" : "status"}>
              <span className={styles.toastIcon} aria-hidden="true">{ICONS[type]}</span>
              <span className={styles.toastBody}>
                <span className={styles.toastTitle}>{toast.title}</span>
                {toast.message && <span className={styles.toastMessage}>{toast.message}</span>}
              </span>
              <button type="button" className={styles.toastClose} aria-label="Cerrar aviso" onClick={() => dismiss(toast.id)}>
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>

      <Modal
        open={pending !== null}
        size="sm"
        title={pending?.title ?? ""}
        onClose={() => close(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>{pending?.cancelLabel ?? "Cancelar"}</Button>
            <Button variant={pending?.tone === "danger" ? "dangerSolid" : "primary"} onClick={() => close(true)}>
              {pending?.confirmLabel ?? "Confirmar"}
            </Button>
          </>
        }
      >
        {pending?.message && <p>{pending.message}</p>}
      </Modal>
    </FeedbackContext.Provider>
  );
}
