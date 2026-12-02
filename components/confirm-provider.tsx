"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CircleCheck, TriangleAlert, X } from "lucide-react";
import styles from "./confirm-provider.module.css";

export type ConfirmOptions = {
  title: string;
  description: string;
  subject?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
};

type PendingRequest = ConfirmOptions & {
  resolve: (confirmed: boolean) => void;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Provides an app-wide centered confirmation modal via `useConfirm()`.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<PendingRequest | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef<PendingRequest | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  const settle = useCallback((confirmed: boolean) => {
    const active = pendingRef.current;
    pendingRef.current = null;
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setRequest(null);
    active?.resolve(confirmed);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (pendingRef.current) {
      pendingRef.current.resolve(false);
      pendingRef.current = null;
    }

    return new Promise<boolean>((resolve) => {
      const next: PendingRequest = { ...options, resolve };
      pendingRef.current = next;
      setRequest(next);
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!request || !dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const frame = window.requestAnimationFrame(() => {
      if (request.tone === "danger") {
        cancelButtonRef.current?.focus();
      } else {
        confirmButtonRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [request]);

  useEffect(() => {
    return () => {
      if (pendingRef.current) {
        pendingRef.current.resolve(false);
        pendingRef.current = null;
      }
    };
  }, []);

  const tone = request?.tone ?? "primary";

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          event.preventDefault();
          settle(false);
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            settle(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" || event.key === "Tab") {
            event.stopPropagation();
          }
        }}
      >
        {request && (
          <div className={styles.card}>
            <div className={styles.header}>
              <div className={styles.titleGroup}>
                <span
                  className={`${styles.iconBadge} ${
                    tone === "danger" ? styles.iconDanger : styles.iconPrimary
                  }`}
                  aria-hidden="true"
                >
                  {tone === "danger" ? <TriangleAlert size={20} /> : <CircleCheck size={20} />}
                </span>
                <h2 id={titleId} className={styles.title}>
                  {request.title}
                </h2>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Close confirmation dialog"
                onClick={() => settle(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className={styles.body}>
              <p id={descriptionId} className={styles.description}>
                {request.description}
              </p>
              {request.subject && <div className={styles.subjectChip}>{request.subject}</div>}
            </div>

            <div className={styles.footer}>
              <button
                ref={cancelButtonRef}
                type="button"
                className={styles.cancelButton}
                onClick={() => settle(false)}
              >
                {request.cancelLabel ?? "Cancel"}
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                className={`${styles.confirmButton} ${
                  tone === "danger" ? styles.confirmDanger : styles.confirmPrimary
                }`}
                onClick={() => settle(true)}
              >
                {request.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}

/**
 * Returns `confirm(options)` from the nearest `ConfirmProvider`.
 */
export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within ConfirmProvider");
  }
  return context;
}
