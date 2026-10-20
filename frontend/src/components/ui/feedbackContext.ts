import { createContext } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastInput {
  type?: ToastType;
  title: string;
  message?: string;
}

export interface ConfirmInput {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" para acciones que borran o no se pueden deshacer. */
  tone?: "default" | "danger";
}

export interface FeedbackApi {
  notify: (toast: ToastInput) => void;
  confirm: (options: ConfirmInput) => Promise<boolean>;
}

export const FeedbackContext = createContext<FeedbackApi | null>(null);
