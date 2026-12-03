"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { CalendarDays, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  addClientSession,
  deleteClientSession,
  getClientSessions,
  updateClientSession,
  type ClientSession,
} from "@/lib/actions/sessions";
import {
  PRESET_SESSION_LABELS,
  canManageClientSessions,
  isPresetSessionLabel,
  suggestNextSessionLabel,
} from "@/lib/rules/sessions";
import { useConfirm } from "@/components/confirm-provider";
import { useToast } from "@/components/toast-provider";
import DateCalendar from "@/components/date-calendar";
import { parseIsoDate } from "@/lib/rules/date-calendar";
import styles from "./client-sessions.module.css";

const sessionDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "long",
  day: "numeric",
});

function formatSessionDate(value: string) {
  return sessionDateFormat.format(new Date(`${value}T12:00:00Z`));
}

function SessionDialog({
  mode,
  initialLabel,
  initialDate,
  saving,
  error,
  onSave,
  onClose,
}: {
  mode: "add" | "edit";
  initialLabel: string;
  initialDate: string;
  saving: boolean;
  error: string;
  onSave: (label: string, date: string) => Promise<void>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialIsPreset = isPresetSessionLabel(initialLabel);
  const [choice, setChoice] = useState(initialIsPreset ? initialLabel : "Other");
  const [customLabel, setCustomLabel] = useState(initialIsPreset ? "" : initialLabel);
  const [date, setDate] = useState(initialDate);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const resolvedLabel = (choice === "Other" ? customLabel : choice).trim();
    if (!resolvedLabel) {
      setLocalError("Enter a session name.");
      return;
    }
    if (!date) {
      setLocalError("Select a session date.");
      return;
    }
    if (!parseIsoDate(date)) {
      setLocalError("Select a valid date.");
      return;
    }
    setLocalError("");
    await onSave(resolvedLabel, date);
  }

  const displayedError = localError || error;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="client-session-dialog-title"
      onClose={onClose}
      onCancel={(event) => {
        if (saving) event.preventDefault();
      }}
    >
      <div className={styles.dialogHeader}>
        <div className={styles.dialogTitle}>
          <CalendarDays size={19} aria-hidden="true" />
          <h3 id="client-session-dialog-title">
            {mode === "add" ? "Add Session" : "Edit Session"}
          </h3>
        </div>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="Close dialog"
          disabled={saving}
          onClick={() => dialogRef.current?.close()}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        {choice === "Other" ? (
          <label className={styles.field}>
            <span>Session</span>
            <input
              type="text"
              value={customLabel}
              onChange={(event) => setCustomLabel(event.target.value)}
              maxLength={80}
              placeholder="e.g., 11th Session or Intake"
              required
              autoFocus
            />
            <button
              type="button"
              className={styles.switchPreset}
              onClick={() => {
                setChoice(PRESET_SESSION_LABELS[0]);
                setCustomLabel("");
              }}
            >
              Choose a preset session
            </button>
          </label>
        ) : (
          <label className={styles.field}>
            <span>Session</span>
            <select value={choice} onChange={(event) => setChoice(event.target.value)}>
              {PRESET_SESSION_LABELS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
              <option value="Other">Other</option>
            </select>
          </label>
        )}

        <div className={styles.field}>
          <label htmlFor="client-session-date">Date</label>
          <DateCalendar
            id="client-session-date"
            calendarLabel="Session"
            value={date}
            onChange={(nextValue) => {
              setDate(nextValue);
              setLocalError("");
            }}
            required
          />
        </div>

        {displayedError && (
          <p className={styles.dialogError} role="alert">
            {displayedError}
          </p>
        )}

        <div className={styles.formActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={saving}
            onClick={() => dialogRef.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" className={styles.primaryButton} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function ClientSessions({ clientId }: { clientId: string }) {
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [sessions, setSessions] = useState<ClientSession[]>([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [dialogMode, setDialogMode] = useState<"add" | "edit" | null>(null);
  const [editingSession, setEditingSession] = useState<ClientSession | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getClientSessions(clientId)
      .then((payload) => {
        if (!active) return;
        setSessions(payload.sessions);
        setRole(payload.role);
        setLoadError("");
      })
      .catch(() => {
        if (active) setLoadError("Session dates could not be loaded. Reload to try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  const canManage = canManageClientSessions(role);

  function openAddDialog() {
    setActionError("");
    setEditingSession(null);
    setDialogMode("add");
  }

  function openEditDialog(session: ClientSession) {
    setActionError("");
    setEditingSession(session);
    setDialogMode("edit");
  }

  function closeDialog() {
    if (saving) return;
    setDialogMode(null);
    setEditingSession(null);
    setActionError("");
  }

  async function handleSave(sessionLabel: string, sessionDate: string) {
    setSaving(true);
    setActionError("");
    try {
      const isEditing = dialogMode === "edit" && editingSession;
      const payload = isEditing
        ? await updateClientSession({
            clientId,
            sessionId: editingSession.id,
            sessionLabel,
            sessionDate,
          })
        : await addClientSession({
            clientId,
            sessionLabel,
            sessionDate,
          });
      setSessions(payload.sessions);
      setDialogMode(null);
      setEditingSession(null);
      showToast(isEditing ? "Session date updated successfully." : "Session date added successfully.");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Unable to save session date.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(session: ClientSession) {
    const confirmed = await confirm({
      title: "Delete session date",
      description: "This recorded session date will be permanently removed.",
      subject: `${session.sessionLabel} · ${formatSessionDate(session.sessionDate)}`,
      confirmLabel: "Delete session",
      tone: "danger",
    });
    if (!confirmed) {
      return;
    }
    setDeletingId(session.id);
    setActionError("");
    try {
      const payload = await deleteClientSession({ clientId, sessionId: session.id });
      setSessions(payload.sessions);
      showToast("Session date deleted.");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Unable to delete session date.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="session-dates-heading">
      <div className={styles.cardHeader}>
        <span className={styles.icon}>
          <CalendarDays size={20} aria-hidden="true" />
        </span>
        <div className={styles.headerText}>
          <h2 id="session-dates-heading">Session Dates</h2>
          <p>Total sessions: {sessions.length}</p>
        </div>
        {canManage && (
          <button type="button" className={styles.addButton} onClick={openAddDialog}>
            <Plus size={15} aria-hidden="true" />
            Add Session
          </button>
        )}
      </div>

      {loading ? (
        <p className={styles.empty}>Loading session dates…</p>
      ) : loadError ? (
        <p className={styles.error} role="alert">
          {loadError}
        </p>
      ) : sessions.length === 0 ? (
        <p className={styles.empty}>No session dates recorded yet.</p>
      ) : (
        <ul className={styles.list} aria-label="Session dates list">
          {sessions.map((session, index) => (
            <li
              key={session.id}
              className={`${styles.sessionRow} ${index === 0 ? styles.sessionRowHighlight : ""}`}
            >
              <div className={styles.sessionInfo}>
                <span className={styles.sessionLabel}>{session.sessionLabel}</span>
                <span className={styles.sessionDate}>{formatSessionDate(session.sessionDate)}</span>
              </div>
              {canManage && (
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.iconAction}
                    aria-label={`Edit ${session.sessionLabel}`}
                    disabled={deletingId === session.id}
                    onClick={() => openEditDialog(session)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconAction} ${styles.deleteAction}`}
                    aria-label={`Delete ${session.sessionLabel}`}
                    disabled={deletingId === session.id}
                    onClick={() => handleDelete(session)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {actionError && !dialogMode && (
        <p className={styles.error} role="alert">
          {actionError}
        </p>
      )}

      {dialogMode && (
        <SessionDialog
          mode={dialogMode}
          initialLabel={
            dialogMode === "edit" && editingSession
              ? editingSession.sessionLabel
              : suggestNextSessionLabel(sessions.map((item) => item.sessionLabel))
          }
          initialDate={dialogMode === "edit" && editingSession ? editingSession.sessionDate : ""}
          saving={saving}
          error={actionError}
          onSave={handleSave}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}
