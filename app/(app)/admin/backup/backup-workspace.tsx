"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, ShieldCheck } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import {
  computeBackupStatus,
  formatBackupTimestamp,
  isExportWithinOneWeek,
  type BackupDataset,
  type BackupLastExports,
} from "@/lib/rules/backup";
import styles from "./backup.module.css";

interface ExportCardConfig {
  dataset: BackupDataset;
  title: string;
  description: string;
  toastLabel: string;
}

const EXPORT_CARDS: readonly ExportCardConfig[] = [
  {
    dataset: "clients",
    title: "Clients",
    description: "Clients, respondents, status, and assigned attorney.",
    toastLabel: "Clients CSV exported successfully.",
  },
  {
    dataset: "attorneys",
    title: "Attorneys",
    description: "Attorney directory, contacts, and linked clients.",
    toastLabel: "Attorneys CSV exported successfully.",
  },
  {
    dataset: "appointments",
    title: "Appointments",
    description: "Scheduled Manila slots, client links, and status.",
    toastLabel: "Appointments CSV exported successfully.",
  },
];

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] || fallback;
}

/**
 * Interactive Backup workspace for exporting client, attorney, and appointment CSVs
 * and monitoring the 7-day backup compliance status.
 */
export default function BackupWorkspace({ initialLastExports }: { initialLastExports: BackupLastExports }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [lastExports, setLastExports] = useState<BackupLastExports>(initialLastExports);
  const [exporting, setExporting] = useState<BackupDataset | null>(null);
  const [error, setError] = useState("");

  const status = computeBackupStatus(lastExports);

  async function handleExport(card: ExportCardConfig) {
    if (exporting) return;
    setExporting(card.dataset);
    setError("");
    try {
      const response = await fetch(`/api/export/${card.dataset}`, { credentials: "same-origin" });
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("text/csv")) {
        throw new Error(`Unable to export ${card.title.toLowerCase()} CSV.`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filenameFromDisposition(
        response.headers.get("content-disposition"),
        `caretracker-${card.dataset}.csv`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      const exportedAt = response.headers.get("x-exported-at") ?? new Date().toISOString();
      setLastExports((current) => ({ ...current, [card.dataset]: exportedAt }));
      showToast(card.toastLabel);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Unable to export ${card.title.toLowerCase()} CSV.`);
    } finally {
      setExporting(null);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <h1>Backup</h1>
          <p>Export client, attorney, and appointment records as CSV (Asia/Manila).</p>
        </div>
        <div
          className={`${styles.stateBadge} ${status.isOverdue ? styles.stateOverdue : styles.stateHealthy}`}
          aria-label={`Backup status: ${status.stateLabel}`}
        >
          <span className={styles.statePrefix}>Status:</span>
          <span>{status.stateLabel}</span>
        </div>
      </header>

      <section
        className={`${styles.banner} ${status.isOverdue ? styles.bannerOverdue : styles.bannerHealthy}`}
        role="status"
        aria-live="polite"
      >
        <div className={styles.bannerLead}>
          <span className={styles.bannerIcon} aria-hidden="true">
            {status.isOverdue ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          </span>
          <p>
            {status.isOverdue
              ? "No CSV export recorded in the last 7 days. Export your records below to keep an up-to-date backup copy."
              : `Latest CSV export recorded on ${formatBackupTimestamp(status.latestExportAt)} (Asia/Manila).`}
          </p>
        </div>
        <span className={styles.bannerPill}>{status.badgeLabel}</span>
      </section>

      <section className={styles.panel} aria-labelledby="csv-exports-heading">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="csv-exports-heading">CSV Exports</h2>
            <p>All exports are recorded in Activity Logs.</p>
          </div>
          <span className={styles.privacyPill}>
            <ShieldCheck size={14} aria-hidden="true" />
            RA 10173 · Handle securely
          </span>
        </div>

        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}

        <div className={styles.cardsGrid}>
          {EXPORT_CARDS.map((card) => {
            const exportedAt = lastExports[card.dataset];
            const recent = isExportWithinOneWeek(exportedAt);
            const busy = exporting === card.dataset;

            return (
              <article key={card.dataset} className={styles.card}>
                <div className={styles.cardTop}>
                  <h3>{card.title}</h3>
                  <span className={styles.fileExt}>.csv</span>
                </div>
                <p className={styles.cardDescription}>{card.description}</p>
                <p className={`${styles.lastExported} ${recent ? styles.lastExportedFresh : styles.lastExportedStale}`}>
                  Last exported: {formatBackupTimestamp(exportedAt)}
                </p>
                <button
                  type="button"
                  className={styles.exportButton}
                  disabled={exporting !== null}
                  onClick={() => handleExport(card)}
                >
                  {busy ? "Exporting…" : `Export ${card.title} CSV`}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
