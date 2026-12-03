import { describe, expect, it } from "vitest";
import {
  BACKUP_OVERDUE_MS,
  buildAppointmentCsvRows,
  buildAttorneyCsvRows,
  buildClientCsvRows,
  computeBackupStatus,
  formatBackupTimestamp,
  isExportWithinOneWeek,
} from "./backup";
import { buildCsvDocument, csvCell } from "./csv";

describe("csv serialization", () => {
  it("escapes quotes, neutralizes formula triggers, and formats BOM + CRLF", () => {
    expect(csvCell('He said "Hi"')).toBe('"He said ""Hi"""');
    expect(csvCell("=CMD()")).toBe('"\'=CMD()"');
    expect(csvCell(" +1+1")).toBe('"\' +1+1"');
    expect(csvCell("-100")).toBe('"\'-100"');
    expect(csvCell("@SUM(A1)")).toBe('"\'@SUM(A1)"');
    expect(csvCell(null)).toBe('""');

    const doc = buildCsvDocument(["Name", "Count"], [["Jane, Doe", 3]]);
    expect(doc).toBe('\uFEFF"Name","Count"\r\n"Jane, Doe","3"\r\n');
  });
});

describe("backup 7-day status rules", () => {
  const now = new Date("2026-12-10T08:00:00.000Z");

  it("reports overdue when no CSV export has ever been recorded", () => {
    const status = computeBackupStatus({ clients: null, attorneys: null, appointments: null }, now);
    expect(status).toEqual({
      isOverdue: true,
      latestExportAt: null,
      stateLabel: "No export in 1 week",
      badgeLabel: "OVERDUE (>1 WEEK)",
    });
  });

  it("reports up to date when any one dataset was exported within 7 days", () => {
    const withinWindow = new Date(now.getTime() - BACKUP_OVERDUE_MS).toISOString();
    const status = computeBackupStatus({ clients: null, attorneys: withinWindow, appointments: null }, now);
    expect(status).toEqual({
      isOverdue: false,
      latestExportAt: withinWindow,
      stateLabel: "Exported within 1 week",
      badgeLabel: "UP TO DATE",
    });
    expect(isExportWithinOneWeek(withinWindow, now)).toBe(true);
  });

  it("reports overdue once the latest export exceeds 7 days by 1 ms", () => {
    const expired = new Date(now.getTime() - BACKUP_OVERDUE_MS - 1).toISOString();
    const status = computeBackupStatus({ clients: expired, attorneys: expired, appointments: null }, now);
    expect(status.isOverdue).toBe(true);
    expect(status.latestExportAt).toBe(expired);
    expect(status.badgeLabel).toBe("OVERDUE (>1 WEEK)");
    expect(isExportWithinOneWeek(expired, now)).toBe(false);
  });

  it("picks the newest export across all datasets", () => {
    const older = "2026-11-20T00:00:00.000Z";
    const newer = "2026-12-09T10:00:00.000Z";
    const status = computeBackupStatus({ clients: older, attorneys: null, appointments: newer }, now);
    expect(status.isOverdue).toBe(false);
    expect(status.latestExportAt).toBe(newer);
  });

  it("formats timestamps in Asia/Manila or returns Never", () => {
    expect(formatBackupTimestamp(null)).toBe("Never");
    expect(formatBackupTimestamp("invalid")).toBe("Never");
    expect(formatBackupTimestamp("2026-12-03T01:05:00.000Z")).toBe("Dec 03, 2026, 9:05 AM");
  });
});

describe("backup CSV row builders", () => {
  it("maps client, respondent, attorney, and archive fields with fallbacks", () => {
    const rows = buildClientCsvRows(
      [
        {
          id: "client-1",
          full_name: "Maria Santos",
          birthdate: "1990-05-10",
          sex: null,
          birthplace: null,
          contact_no: "0917-123-4567",
          email: "maria@example.test",
          facebook_account: null,
          address: "Mandaluyong City",
          status: "inactive",
          is_archived: true,
          created_at: "2026-12-01T02:30:00.000Z",
          attorneys: null,
          respondents: {
            full_name: "Jose Santos",
            birthdate: "1988-02-01",
            sex: "Male",
            birthplace: "Pasig City",
            contact_no: "0918-111-2222",
            email: "jose@example.test",
            facebook_account: "fb.com/jose",
            address: "Pasig City",
          },
        },
      ],
      "2026-12-03",
    );

    expect(rows[0]).toEqual([
      "client-1",
      "Maria Santos",
      "1990-05-10",
      36,
      "Not recorded",
      "Not recorded",
      "0917-123-4567",
      "maria@example.test",
      "Not provided",
      "Mandaluyong City",
      "Inactive",
      "Yes",
      "Jose Santos",
      "1988-02-01",
      38,
      "Male",
      "Pasig City",
      "0918-111-2222",
      "jose@example.test",
      "fb.com/jose",
      "Pasig City",
      "No current attorney",
      "",
      "",
      "Dec 01, 2026, 10:30 AM",
    ]);
  });

  it("computes attorney linked client counts across active, inactive, and archived clients", () => {
    const rows = buildAttorneyCsvRows(
      [
        {
          id: "atty-1",
          full_name: "Atty. Cruz",
          contact_no: "0917-000-0001",
          email: "cruz@example.test",
          is_archived: false,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      [
        { attorney_id: "atty-1", status: "active", is_archived: false },
        { attorney_id: "atty-1", status: "inactive", is_archived: false },
        { attorney_id: "atty-1", status: "active", is_archived: true },
        { attorney_id: null, status: "active", is_archived: false },
      ],
    );

    expect(rows[0]).toEqual([
      "atty-1",
      "Atty. Cruz",
      "0917-000-0001",
      "cruz@example.test",
      1,
      1,
      2,
      1,
      "No",
      "Dec 01, 2026, 8:00 AM",
    ]);
  });

  it("maps client and guest appointments in Asia/Manila time", () => {
    const rows = buildAppointmentCsvRows([
      {
        id: "appt-1",
        client_id: "client-1",
        guest_name: null,
        scheduled_at: "2026-12-03T01:00:00.000Z",
        reason: "Initial Intake",
        status: "confirmed",
        created_at: "2026-12-02T04:15:00.000Z",
        clients: {
          full_name: "Maria Santos",
          contact_no: "0917-123-4567",
          email: "maria@example.test",
          is_archived: false,
        },
      },
      {
        id: "appt-2",
        client_id: null,
        guest_name: "Walk-in Guest",
        scheduled_at: "2026-12-03T06:00:00.000Z",
        reason: "Consultation",
        status: "cancelled",
        created_at: "2026-12-02T05:00:00.000Z",
        clients: null,
      },
    ]);

    expect(rows[0]).toEqual([
      "appt-1",
      "Dec 03, 2026",
      "9:00 AM",
      "Maria Santos",
      "Client",
      "0917-123-4567",
      "maria@example.test",
      "No",
      "Initial Intake",
      "Confirmed",
      "Dec 02, 2026, 12:15 PM",
    ]);
    expect(rows[1]).toEqual([
      "appt-2",
      "Dec 03, 2026",
      "2:00 PM",
      "Walk-in Guest",
      "Guest",
      "",
      "",
      "No",
      "Consultation",
      "Cancelled",
      "Dec 02, 2026, 1:00 PM",
    ]);
  });
});
