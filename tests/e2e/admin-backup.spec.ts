import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Download, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

function localEnvironment() {
  const content = readFileSync(".env.local", "utf8");
  const values = Object.fromEntries(
    content
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index), line.slice(index + 1).replace(/^['"]|['"]$/g, "")];
      }),
  );
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(values.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
    throw new Error("Backup E2E requires local Supabase");
  }
  return values;
}

async function setStepUp(page: Page, userId: string, secret: string) {
  const payload = Buffer.from(JSON.stringify({ userId, verifiedAt: Date.now() })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  await page.context().addCookies([
    { name: "step_up", value: `${payload}.${signature}`, url: "http://localhost:3000", httpOnly: true, sameSite: "Lax" },
  ]);
}

async function signInAs(page: Page, email: string, password: string, userId: string, secret: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In to Portal" }).click();
  await expect(page).toHaveURL(/\/(mfa|dashboard)/, { timeout: 30_000 });
  await setStepUp(page, userId, secret);
}

async function readDownloadText(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  let text = "";
  for await (const chunk of stream) {
    text += chunk.toString();
  }
  return text;
}

test("Admin exports clients, attorneys, and appointments CSVs while Secretary and Staff are denied", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const env = localEnvironment();
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const password = `Test-${randomUUID()}-aA1!`;

  const adminEmail = `backup-admin-${suffix}@example.test`;
  const secretaryEmail = `backup-sec-${suffix}@example.test`;
  const staffEmail = `backup-staff-${suffix}@example.test`;

  const createdAdmin = await admin.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Fake Backup Admin ${suffix}` },
  });
  const createdSecretary = await admin.auth.admin.createUser({
    email: secretaryEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Fake Backup Secretary ${suffix}` },
  });
  const createdStaff = await admin.auth.admin.createUser({
    email: staffEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Fake Backup Staff ${suffix}` },
  });

  if (
    createdAdmin.error ||
    !createdAdmin.data.user ||
    createdSecretary.error ||
    !createdSecretary.data.user ||
    createdStaff.error ||
    !createdStaff.data.user
  ) {
    throw createdAdmin.error ?? createdSecretary.error ?? createdStaff.error ?? new Error("User fixture failed");
  }

  const adminId = createdAdmin.data.user.id;
  const secretaryId = createdSecretary.data.user.id;
  const staffId = createdStaff.data.user.id;
  const attorneyId = randomUUID();
  const activeClientId = randomUUID();
  const archivedClientId = randomUUID();
  const appointmentId = randomUUID();

  try {
    const [adminProfile, secretaryProfile, staffProfile] = await Promise.all([
      admin.from("profiles").update({ role: "admin", status: "active" }).eq("id", adminId),
      admin.from("profiles").update({ role: "secretary", status: "active" }).eq("id", secretaryId),
      admin.from("profiles").update({ role: "staff", status: "active" }).eq("id", staffId),
    ]);
    if (adminProfile.error || secretaryProfile.error || staffProfile.error) {
      throw adminProfile.error ?? secretaryProfile.error ?? staffProfile.error;
    }

    const attorneyName = `Atty. Fake Backup ${suffix}`;
    const { error: attyError } = await admin.from("attorneys").insert({
      id: attorneyId,
      full_name: attorneyName,
      contact_no: "0917-555-0101",
      email: `backup-atty-${suffix}@example.test`,
    });
    if (attyError) throw attyError;

    const activeClientName = `Fake Active Backup Client ${suffix}`;
    const archivedClientName = `Fake Archived Backup Client ${suffix}`;
    const { error: activeClientError } = await admin.from("clients").insert({
      id: activeClientId,
      full_name: activeClientName,
      birthdate: "1992-04-15",
      sex: "Female",
      birthplace: "Mandaluyong City",
      contact_no: "0917-555-0102",
      email: `backup-client-${suffix}@example.test`,
      facebook_account: "fb.com/backup-client",
      address: "101 Sample St, Mandaluyong",
      attorney_id: attorneyId,
      status: "active",
      is_archived: false,
      created_by: adminId,
    });
    if (activeClientError) throw activeClientError;

    const { error: activeRespError } = await admin.from("respondents").insert({
      client_id: activeClientId,
      full_name: `Fake Respondent ${suffix}`,
      birthdate: "1990-08-20",
      sex: "Male",
      birthplace: "Quezon City",
      contact_no: "0917-555-0103",
      email: `backup-resp-${suffix}@example.test`,
      address: "202 Sample St, Quezon City",
    });
    if (activeRespError) throw activeRespError;

    const { error: archivedClientError } = await admin.from("clients").insert({
      id: archivedClientId,
      full_name: archivedClientName,
      birthdate: "1989-11-02",
      sex: "Non-Binary",
      birthplace: "Makati City",
      contact_no: "0917-555-0104",
      email: `backup-archived-${suffix}@example.test`,
      address: "303 Sample St, Makati",
      attorney_id: attorneyId,
      status: "inactive",
      is_archived: true,
      created_by: adminId,
    });
    if (archivedClientError) throw archivedClientError;

    const { error: archivedRespError } = await admin.from("respondents").insert({
      client_id: archivedClientId,
      full_name: `Fake Archived Respondent ${suffix}`,
      birthdate: "1988-03-12",
      sex: "Prefer not to Say",
      birthplace: "Pasig City",
      contact_no: "0917-555-0105",
      email: `backup-arch-resp-${suffix}@example.test`,
      address: "404 Sample St, Pasig",
    });
    if (archivedRespError) throw archivedRespError;

    // Pick a far-future 9:00 AM Manila slot using suffix bytes so parallel/repeat runs do not collide.
    const dayOffset = (parseInt(suffix.slice(0, 4), 16) % 28) + 1;
    const monthOffset = (parseInt(suffix.slice(4, 8), 16) % 12) + 1;
    const scheduledIso = `2031-${String(monthOffset).padStart(2, "0")}-${String(dayOffset).padStart(2, "0")}T01:00:00.000Z`;
    const apptReason = `Backup Intake ${suffix}`;
    const { error: apptError } = await admin.from("appointments").insert({
      id: appointmentId,
      client_id: activeClientId,
      scheduled_at: scheduledIso,
      reason: apptReason,
      status: "confirmed",
      created_by: secretaryId,
    });
    if (apptError) throw apptError;

    await signInAs(page, adminEmail, password, adminId, env.STEP_UP_SECRET);
    await page.goto("/admin/backup", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Backup", exact: true })).toBeVisible();
    await expect(page.getByText("Asia/Manila")).toHaveCount(0);
    await expect(page.getByText("RA 10173 · Handle securely")).toHaveCount(0);

    const clientsDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Clients CSV" }).click();
    const clientsDownload = await clientsDownloadPromise;
    await expect(page.getByRole("status").filter({ hasText: "Clients CSV exported successfully." })).toBeVisible();
    const clientsCsv = await readDownloadText(clientsDownload);
    expect(clientsCsv).toContain("Petitioner Name");
    expect(clientsCsv).toContain(activeClientName);
    expect(clientsCsv).toContain(archivedClientName);
    expect(clientsCsv).toContain(`Fake Respondent ${suffix}`);
    expect(clientsCsv).toContain(attorneyName);

    const attorneysDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Attorneys CSV" }).click();
    const attorneysDownload = await attorneysDownloadPromise;
    await expect(page.getByRole("status").filter({ hasText: "Attorneys CSV exported successfully." })).toBeVisible();
    const attorneysCsv = await readDownloadText(attorneysDownload);
    expect(attorneysCsv).toContain("Attorney Name");
    expect(attorneysCsv).toContain(attorneyName);
    expect(attorneysCsv).toContain("Archived Clients");

    const appointmentsDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Appointments CSV" }).click();
    const appointmentsDownload = await appointmentsDownloadPromise;
    await expect(page.getByRole("status").filter({ hasText: "Appointments CSV exported successfully." })).toBeVisible();
    const appointmentsCsv = await readDownloadText(appointmentsDownload);
    expect(appointmentsCsv).toContain("Appointment ID");
    expect(appointmentsCsv).toContain(apptReason);
    expect(appointmentsCsv).toContain(activeClientName);

    await expect(page.getByText("Exported within 1 week")).toBeVisible();
    await expect(page.getByText("UP TO DATE")).toBeVisible();
    await expect(page.getByText("Last exported: Never")).toHaveCount(0);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Exported within 1 week")).toBeVisible();
    await expect(page.getByText("UP TO DATE")).toBeVisible();
    await expect(page.getByText("Last exported: Never")).toHaveCount(0);

    await page.goto("/admin/logs", { waitUntil: "domcontentloaded" });
    await page.locator('select[name="activity"]').selectOption("export");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText("Exported clients CSV").first()).toBeVisible();
    await expect(page.getByText("Exported attorneys CSV").first()).toBeVisible();
    await expect(page.getByText("Exported appointments CSV").first()).toBeVisible();

    await page.goto("/admin/backup", { waitUntil: "domcontentloaded" });
    for (const theme of ["light", "dark"]) {
      const current = await page.locator("[data-theme]").first().getAttribute("data-theme");
      if (current !== theme) {
        await page.getByRole("button", { name: `Switch to ${theme} theme` }).first().click();
      }
      await expect(page.locator("[data-theme]").first()).toHaveAttribute("data-theme", theme);
    }

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 740 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole("button", { name: "Export Clients CSV" })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }

    for (const deniedUser of [
      { email: secretaryEmail, id: secretaryId },
      { email: staffEmail, id: staffId },
    ]) {
      const ctx = await browser.newContext();
      const deniedPage = await ctx.newPage();
      try {
        await signInAs(deniedPage, deniedUser.email, password, deniedUser.id, env.STEP_UP_SECRET);
        await deniedPage.goto("/admin/backup", { waitUntil: "domcontentloaded" });
        await expect(deniedPage).toHaveURL(/\/dashboard/);
        for (const endpoint of ["/api/export/clients", "/api/export/attorneys", "/api/export/appointments"]) {
          const response = await deniedPage.request.get(endpoint);
          expect(response.status()).toBe(403);
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await admin.from("appointments").update({ status: "cancelled" }).eq("id", appointmentId);
    await admin.from("clients").update({ is_archived: true }).in("id", [activeClientId, archivedClientId]);
    await admin.from("attorneys").update({ is_archived: true }).eq("id", attorneyId);
    await admin.from("profiles").update({ status: "disabled" }).in("id", [adminId, secretaryId, staffId]);
  }
});
