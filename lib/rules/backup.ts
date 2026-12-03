import { ageFromBirthdate } from "@/lib/validation/client";
import { formatLogDateTime } from "@/lib/rules/activity-logs";
import type { CsvValue } from "@/lib/rules/csv";

export const BACKUP_DATASETS = ["clients", "attorneys", "appointments"] as const;
export type BackupDataset = (typeof BACKUP_DATASETS)[number];
export type BackupLastExports = Record<BackupDataset, string | null>;

export const BACKUP_OVERDUE_DAYS = 7;
export const BACKUP_OVERDUE_MS = BACKUP_OVERDUE_DAYS * 24 * 60 * 60 * 1000;

export interface BackupStatusSummary {
  isOverdue: boolean;
  latestExportAt: string | null;
  stateLabel: "No export in 1 week" | "Exported within 1 week";
  badgeLabel: "OVERDUE (>1 WEEK)" | "UP TO DATE";
}

export interface BackupClientRow {
  id: string;
  full_name: string;
  birthdate: string;
  sex: string | null;
  birthplace: string | null;
  contact_no: string;
  email: string;
  facebook_account: string | null;
  address: string;
  status: string;
  is_archived: boolean;
  created_at: string;
  attorneys:
    | { full_name: string; contact_no: string; email: string }
    | { full_name: string; contact_no: string; email: string }[]
    | null;
  respondents:
    | {
        full_name: string;
        birthdate: string;
        sex: string | null;
        birthplace: string | null;
        contact_no: string;
        email: string;
        facebook_account: string | null;
        address: string;
      }
    | {
        full_name: string;
        birthdate: string;
        sex: string | null;
        birthplace: string | null;
        contact_no: string;
        email: string;
        facebook_account: string | null;
        address: string;
      }[]
    | null;
}

export interface BackupAttorneyRow {
  id: string;
  full_name: string;
  contact_no: string;
  email: string;
  is_archived: boolean;
  created_at: string;
}

export interface BackupAttorneyClientLink {
  attorney_id: string | null;
  status: string;
  is_archived: boolean;
}

export interface BackupAppointmentRow {
  id: string;
  client_id: string | null;
  guest_name: string | null;
  scheduled_at: string;
  reason: string;
  status: string;
  created_at: string;
  clients:
    | { full_name: string; contact_no: string; email: string; is_archived: boolean }
    | { full_name: string; contact_no: string; email: string; is_archived: boolean }[]
    | null;
}

export const CLIENT_CSV_HEADERS = [
  "Client ID",
  "Petitioner Name",
  "Petitioner Birthdate",
  "Petitioner Age",
  "Petitioner Sex",
  "Petitioner Birthplace",
  "Petitioner Contact No.",
  "Petitioner Email",
  "Petitioner Facebook Account",
  "Petitioner Address",
  "Status",
  "Archived",
  "Respondent Name",
  "Respondent Birthdate",
  "Respondent Age",
  "Respondent Sex",
  "Respondent Birthplace",
  "Respondent Contact No.",
  "Respondent Email",
  "Respondent Facebook Account",
  "Respondent Address",
  "Assigned Attorney",
  "Attorney Contact No.",
  "Attorney Email",
  "Created At (Manila)",
] as const;

export const ATTORNEY_CSV_HEADERS = [
  "Attorney ID",
  "Attorney Name",
  "Contact No.",
  "Email",
  "Active Clients",
  "Inactive Clients",
  "Total Current Clients",
  "Archived Clients",
  "Archived",
  "Created At (Manila)",
] as const;

export const APPOINTMENT_CSV_HEADERS = [
  "Appointment ID",
  "Date (Manila)",
  "Time (Manila)",
  "Client / Guest Name",
  "Booking Type",
  "Client Contact No.",
  "Client Email",
  "Client Archived",
  "Reason",
  "Status",
  "Created At (Manila)",
] as const;

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function titleStatus(value: string): string {
  if (!value) return "";
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

/**
 * Formats an ISO timestamp in Asia/Manila for backup cards and CSV audit columns.
 */
export function formatBackupTimestamp(iso: string | null): string {
  if (!iso) return "Never";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Never";
  const stamp = formatLogDateTime(iso);
  return `${stamp.date}, ${stamp.time}`;
}

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Manila for export filenames and age checks.
 */
export function manilaDateSlug(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Computes whether any CSV backup export occurred within the past 7 days.
 */
export function computeBackupStatus(lastExports: BackupLastExports, now = new Date()): BackupStatusSummary {
  let latestMs = -Infinity;
  let latestExportAt: string | null = null;

  for (const dataset of BACKUP_DATASETS) {
    const candidate = lastExports[dataset];
    if (!candidate) continue;
    const ms = Date.parse(candidate);
    if (Number.isNaN(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latestExportAt = candidate;
    }
  }

  const isOverdue = !latestExportAt || now.getTime() - latestMs > BACKUP_OVERDUE_MS;
  return {
    isOverdue,
    latestExportAt,
    stateLabel: isOverdue ? "No export in 1 week" : "Exported within 1 week",
    badgeLabel: isOverdue ? "OVERDUE (>1 WEEK)" : "UP TO DATE",
  };
}

/**
 * Returns true if the given ISO timestamp is within the past 7 days.
 */
export function isExportWithinOneWeek(iso: string | null, now = new Date()): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return false;
  return now.getTime() - ms <= BACKUP_OVERDUE_MS;
}

/**
 * Maps client, respondent, and attorney records into CSV backup rows.
 */
export function buildClientCsvRows(rows: readonly BackupClientRow[], todayManila = manilaDateSlug()): CsvValue[][] {
  return rows.map((client) => {
    const respondent = firstRelation(client.respondents);
    const attorney = firstRelation(client.attorneys);
    const petitionerAge = ageFromBirthdate(client.birthdate, todayManila);
    const respondentAge = respondent ? ageFromBirthdate(respondent.birthdate, todayManila) : null;

    return [
      client.id,
      client.full_name,
      client.birthdate,
      petitionerAge ?? "",
      client.sex ?? "Not recorded",
      client.birthplace ?? "Not recorded",
      client.contact_no,
      client.email,
      client.facebook_account ?? "Not provided",
      client.address,
      titleStatus(client.status),
      client.is_archived ? "Yes" : "No",
      respondent?.full_name ?? "",
      respondent?.birthdate ?? "",
      respondentAge ?? "",
      respondent ? (respondent.sex ?? "Not recorded") : "",
      respondent ? (respondent.birthplace ?? "Not recorded") : "",
      respondent?.contact_no ?? "",
      respondent?.email ?? "",
      respondent ? (respondent.facebook_account ?? "Not provided") : "",
      respondent?.address ?? "",
      attorney?.full_name ?? "No current attorney",
      attorney?.contact_no ?? "",
      attorney?.email ?? "",
      formatBackupTimestamp(client.created_at),
    ];
  });
}

/**
 * Maps attorney records and linked-client counts into CSV backup rows.
 */
export function buildAttorneyCsvRows(
  attorneys: readonly BackupAttorneyRow[],
  clientLinks: readonly BackupAttorneyClientLink[],
): CsvValue[][] {
  const counts = new Map<string, { active: number; inactive: number; archived: number }>();
  for (const link of clientLinks) {
    if (!link.attorney_id) continue;
    const entry = counts.get(link.attorney_id) ?? { active: 0, inactive: 0, archived: 0 };
    if (link.is_archived) {
      entry.archived += 1;
    } else if (link.status === "active") {
      entry.active += 1;
    } else {
      entry.inactive += 1;
    }
    counts.set(link.attorney_id, entry);
  }

  return attorneys.map((attorney) => {
    const stats = counts.get(attorney.id) ?? { active: 0, inactive: 0, archived: 0 };
    return [
      attorney.id,
      attorney.full_name,
      attorney.contact_no,
      attorney.email,
      stats.active,
      stats.inactive,
      stats.active + stats.inactive,
      stats.archived,
      attorney.is_archived ? "Yes" : "No",
      formatBackupTimestamp(attorney.created_at),
    ];
  });
}

/**
 * Maps appointment records (client and guest) into Manila-formatted CSV backup rows.
 */
export function buildAppointmentCsvRows(rows: readonly BackupAppointmentRow[]): CsvValue[][] {
  return rows.map((appointment) => {
    const client = firstRelation(appointment.clients);
    const stamp = formatLogDateTime(appointment.scheduled_at);
    const isGuest = !appointment.client_id;

    return [
      appointment.id,
      stamp.date,
      stamp.time,
      client?.full_name ?? appointment.guest_name ?? "",
      isGuest ? "Guest" : "Client",
      client?.contact_no ?? "",
      client?.email ?? "",
      client ? (client.is_archived ? "Yes" : "No") : "No",
      appointment.reason,
      titleStatus(appointment.status),
      formatBackupTimestamp(appointment.created_at),
    ];
  });
}
