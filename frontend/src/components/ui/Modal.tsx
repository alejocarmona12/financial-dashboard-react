import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Button from "./Button";
import styles from "./ui.module.css";

// Pila de modales abiertos: solo el de arriba responde a Escape y Tab
// (por ejemplo, una confirmación abierta encima del expediente de una orden).
const openStack: string[] = [];

interface ModalProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  /**
   * Pie del modal. Si es una función, recibe `requestClose`, que respeta el
   * aviso de cambios sin guardar (usalo en el botón Cancelar).
   */
  footer?: ReactNode | ((requestClose: () => void) => ReactNode);
  size?: "sm" | "md" | "lg";
  children?: ReactNode;
  /** Evita cerrar con Escape o clic afuera (por ejemplo, mientras se guarda). */
  locked?: boolean;
  /** Si hay cambios sin guardar, se pide confirmación antes de cerrar. */
  dirty?: boolean;
}

export default function Modal({ open, title, description, onClose, footer, size = "md", children, locked = false, dirty = false }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Se leen por referencia para no reiniciar el modal (foco, scroll) en cada cambio.
  const stateRef = useRef({ onClose, locked, dirty });
  stateRef.current = { onClose, locked, dirty };

  const requestClose = useCallback(() => {
    const { locked: isLocked, dirty: isDirty, onClose: close } = stateRef.current;
    if (isLocked) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    close();
  }, []);

  useEffect(() => {
    if (!open) {
      setConfirmDiscard(false);
      return;
    }

    openStack.push(titleId);
    const isTop = () => openStack[openStack.length - 1] === titleId;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const firstField = dialogRef.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, button:not([data-close])");
    (firstField ?? dialogRef.current)?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
      }

      // Mantiene el foco dentro del modal al usar Tab.
      if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      const index = openStack.lastIndexOf(titleId);
      if (index !== -1) openStack.splice(index, 1);
      if (openStack.length === 0) document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, titleId, requestClose]);

  if (!open) return null;

  const sizeClass = size === "lg" ? styles.modalLg : size === "sm" ? styles.modalSm : "";
  const footerContent = typeof footer === "function" ? footer(requestClose) : footer;

  return createPortal(
    <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div ref={dialogRef} className={`${styles.modal} ${sizeClass}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className={styles.modalHeader}>
          <div>
            <h2 id={titleId} className={styles.modalTitle}>{title}</h2>
            {description && <p className={styles.modalDescription}>{description}</p>}
          </div>
          <Button variant="ghost" size="sm" iconOnly icon={<X size={18} />} aria-label="Cerrar" data-close onClick={requestClose} disabled={locked} />
        </div>
        <div className={styles.modalBody}>{children}</div>
        {confirmDiscard ? (
          <div className={styles.discardBar} role="alertdialog" aria-label="Cambios sin guardar">
            <span>Tenés cambios sin guardar. ¿Querés descartarlos?</span>
            <div className={styles.discardActions}>
              <Button variant="secondary" size="sm" onClick={() => setConfirmDiscard(false)} autoFocus>Seguir editando</Button>
              <Button variant="dangerSolid" size="sm" onClick={() => { setConfirmDiscard(false); onClose(); }}>Descartar cambios</Button>
            </div>
          </div>
        ) : (
          footerContent && <div className={styles.modalFooter}>{footerContent}</div>
        )}
      </div>
    </div>,
    document.body
  );
}
