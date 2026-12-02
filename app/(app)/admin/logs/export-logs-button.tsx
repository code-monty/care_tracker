"use client";

import { useState } from "react";
import { useToast } from "@/components/toast-provider";
import styles from "./logs.module.css";

/**
 * Downloads filtered activity logs as CSV and confirms success with an animated toast.
 */
export function ExportLogsButton({ exportUrl }: { exportUrl: string }) {
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    setError("");
    try {
      const response = await fetch(exportUrl, { credentials: "same-origin" });
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("text/csv")) {
        throw new Error("Unable to export activity logs.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "caretracker-activity-logs.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      showToast("Activity logs exported successfully.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to export activity logs.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={styles.exportWrap}>
      <button type="button" className={styles.export} disabled={exporting} onClick={handleExport}>
        {exporting ? "Exporting…" : "Export to CSV"}
      </button>
      {error && (
        <p role="alert" className={styles.exportError}>
          {error}
        </p>
      )}
    </div>
  );
}
