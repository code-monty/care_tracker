"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, X } from "lucide-react";
import styles from "./toast-provider.module.css";

type ToastItem = {
  id: string;
  message: string;
  closing: boolean;
};

type ToastContextValue = {
  showToast: (message: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_DURATION_MS = 5000;
const TOAST_EXIT_MS = 180;
const MAX_TOASTS = 3;

/**
 * Provides an app-wide animated toast notification viewport for action confirmations.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimersFor = useCallback((id: string) => {
    const autoTimer = timersRef.current.get(`auto:${id}`);
    if (autoTimer !== undefined) {
      window.clearTimeout(autoTimer);
      timersRef.current.delete(`auto:${id}`);
    }
    const exitTimer = timersRef.current.get(`exit:${id}`);
    if (exitTimer !== undefined) {
      window.clearTimeout(exitTimer);
      timersRef.current.delete(`exit:${id}`);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      const autoTimer = timersRef.current.get(`auto:${id}`);
      if (autoTimer !== undefined) {
        window.clearTimeout(autoTimer);
        timersRef.current.delete(`auto:${id}`);
      }
      if (timersRef.current.has(`exit:${id}`)) return;

      setToasts((current) => current.map((item) => (item.id === id ? { ...item, closing: true } : item)));

      const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : TOAST_EXIT_MS;
      const exitTimer = window.setTimeout(() => {
        timersRef.current.delete(`exit:${id}`);
        setToasts((current) => current.filter((item) => item.id !== id));
      }, delay);
      timersRef.current.set(`exit:${id}`, exitTimer);
    },
    [],
  );

  const showToast = useCallback(
    (message: string) => {
      const id = crypto.randomUUID();
      setToasts((current) => {
        const next = [...current, { id, message, closing: false }];
        if (next.length > MAX_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_TOASTS);
          evicted.forEach((item) => clearTimersFor(item.id));
          return next.slice(-MAX_TOASTS);
        }
        return next;
      });

      const autoTimer = window.setTimeout(() => {
        timersRef.current.delete(`auto:${id}`);
        dismissToast(id);
      }, TOAST_DURATION_MS);
      timersRef.current.set(`auto:${id}`, autoTimer);
    },
    [clearTimersFor, dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className={styles.viewport} aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`${styles.toast} ${toast.closing ? styles.closing : ""}`}
          >
            <span className={styles.icon} aria-hidden="true">
              <CheckCircle2 size={18} />
            </span>
            <span className={styles.message}>{toast.message}</span>
            <button
              type="button"
              className={styles.closeButton}
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Returns `showToast(message)` from the nearest `ToastProvider`.
 */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}
