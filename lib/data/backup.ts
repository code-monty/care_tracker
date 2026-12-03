import "server-only";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  APPOINTMENT_CSV_HEADERS,
  ATTORNEY_CSV_HEADERS,
  BACKUP_DATASETS,
  CLIENT_CSV_HEADERS,
  buildAppointmentCsvRows,
  buildAttorneyCsvRows,
  buildClientCsvRows,
  computeBackupStatus,
  manilaDateSlug,
  type BackupAppointmentRow,
  type BackupAttorneyClientLink,
  type BackupAttorneyRow,
  type BackupClientRow,
  type BackupDataset,
  type BackupLastExports,
} from "@/lib/rules/backup";
import { buildCsvDocument } from "@/lib/rules/csv";

const EXPORT_PAGE_SIZE = 500;

/**
 * Ensures only active Admins can read backup status or download backup exports.
 */
export async function requireBackupAdmin() {
  const session = await requireActiveUser();
  if (session.profile.role !== "admin") redirect("/dashboard");
  return session;
}

async function fetchAllPages<T>(
  fetchPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += EXPORT_PAGE_SIZE) {
    const { data, error } = await fetchPage(start, start + EXPORT_PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (data?.length) rows.push(...data);
    if (!data || data.length < EXPORT_PAGE_SIZE) break;
  }
  return rows;
}

/**
 * Queries activity_log for the most recent export timestamp of each backup dataset.
 */
export async function getBackupStatusSummary() {
  await requireBackupAdmin();
  const db = await createClient();

  const results = await Promise.all(
    BACKUP_DATASETS.map(async (dataset) => {
      const { data, error } = await db
        .from("activity_log")
        .select("created_at")
        .eq("action", "export")
        .eq("entity_type", dataset)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1);
      if (error) throw error;
      return [dataset, data?.[0]?.created_at ?? null] as const;
    }),
  );

  const lastExports = Object.fromEntries(results) as BackupLastExports;
  return {
    lastExports,
    status: computeBackupStatus(lastExports),
  };
}

async function buildDatasetCsv(dataset: BackupDataset): Promise<string> {
  const db = await createClient();

  if (dataset === "clients") {
    const clients = await fetchAllPages<BackupClientRow>((start, end) =>
      db
        .from("clients")
        .select(
          "id,full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address,status,is_archived,created_at,attorneys(full_name,contact_no,email),respondents(full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address)",
        )
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(start, end),
    );
    return buildCsvDocument(CLIENT_CSV_HEADERS, buildClientCsvRows(clients));
  }

  if (dataset === "attorneys") {
    const [attorneys, clientLinks] = await Promise.all([
      fetchAllPages<BackupAttorneyRow>((start, end) =>
        db
          .from("attorneys")
          .select("id,full_name,contact_no,email,is_archived,created_at")
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(start, end),
      ),
      fetchAllPages<BackupAttorneyClientLink>((start, end) =>
        db
          .from("clients")
          .select("attorney_id,status,is_archived")
          .order("id", { ascending: true })
          .range(start, end),
      ),
    ]);
    return buildCsvDocument(ATTORNEY_CSV_HEADERS, buildAttorneyCsvRows(attorneys, clientLinks));
  }

  const appointments = await fetchAllPages<BackupAppointmentRow>((start, end) =>
    db
      .from("appointments")
      .select("id,client_id,guest_name,scheduled_at,reason,status,created_at,clients(full_name,contact_no,email,is_archived)")
      .order("scheduled_at", { ascending: true })
      .order("id", { ascending: true })
      .range(start, end),
  );
  return buildCsvDocument(APPOINTMENT_CSV_HEADERS, buildAppointmentCsvRows(appointments));
}

/**
 * Authorizes Admin access, generates a full CSV backup, records the audit log entry, and returns the download response.
 */
export async function exportBackupCsvResponse(dataset: BackupDataset): Promise<NextResponse> {
  const { user, profile } = await requireActiveUser();
  if (profile.role !== "admin") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const csv = await buildDatasetCsv(dataset);
  const exportedAt = new Date().toISOString();
  const { error } = await createAdminClient().rpc("log_activity", {
    p_actor_id: user.id,
    p_action: "export",
    p_entity_type: dataset,
    p_entity_id: null,
  });
  if (error) {
    throw new Error(`Unable to audit ${dataset} export`);
  }

  const filename = `caretracker-${dataset}-${manilaDateSlug()}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Exported-At": exportedAt,
    },
  });
}
