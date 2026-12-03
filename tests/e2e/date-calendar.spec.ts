import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

function readLocalEnv() {
  return Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => {
        const split = line.indexOf("=");
        return [line.slice(0, split), line.slice(split + 1).replace(/^['"]|['"]$/g, "")];
      }),
  );
}

function stepUpCookie(secret: string, userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId, verifiedAt: Date.now() })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return {
    name: "step_up",
    value: `${payload}.${signature}`,
    url: "http://localhost:3000",
    httpOnly: true,
    sameSite: "Lax" as const,
  };
}

test.use({ actionTimeout: 15_000 });

test("DateCalendar supports Year -> Month -> Day selection across Add Client, Edit Client, Session Dates, and Procedures", async ({
  page,
}) => {
  test.setTimeout(360_000);
  const env = readLocalEnv();
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
    throw new Error("Local Supabase required");
  }
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const adminEmail = `cal-admin-${suffix}@example.test`;
  const password = `Test-${randomUUID()}-aA1!`;

  const created = await db.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
  if (created.error || !created.data.user) throw created.error ?? new Error("Unable to create admin user");
  const adminId = created.data.user.id;
  await db.from("profiles").update({ full_name: `Fake Cal Admin ${suffix}`, role: "admin", status: "active" }).eq("id", adminId);

  const { data: attorney, error: attorneyError } = await db
    .from("attorneys")
    .insert({ full_name: `Fake Cal Attorney ${suffix}`, contact_no: "0912-345-6789", email: `cal-atty-${suffix}@example.test` })
    .select("id")
    .single();
  if (attorneyError || !attorney) throw attorneyError ?? new Error("Unable to seed attorney");

  const { data: client, error: clientError } = await db
    .from("clients")
    .insert({
      full_name: `Fake Cal Client ${suffix}`,
      birthdate: "1990-01-01",
      sex: "Male",
      birthplace: "Manila",
      contact_no: "0912-345-6789",
      email: `cal-client-${suffix}@example.test`,
      address: "Fake address",
      attorney_id: attorney.id,
      created_by: adminId,
    })
    .select("id")
    .single();
  if (clientError || !client) throw clientError ?? new Error("Unable to seed client");

  const { error: respondentError } = await db.from("respondents").insert({
    client_id: client.id,
    full_name: `Fake Cal Respondent ${suffix}`,
    birthdate: "1991-01-01",
    sex: "Female",
    birthplace: "Quezon City",
    contact_no: "0912-345-6789",
    email: `cal-resp-${suffix}@example.test`,
    address: "Fake address",
  });
  if (respondentError) throw respondentError;

  try {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(adminEmail);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign In to Portal" }).click();
    await expect(page).toHaveURL(/\/(mfa|dashboard)/, { timeout: 30_000 });
    await page.context().addCookies([stepUpCookie(env.STEP_UP_SECRET, adminId)]);

    // 1. Add New Client — Year -> Month -> Day drill-down in dark mode
    await page.goto("/clients");
    await page.getByRole("button", { name: "Add Clients" }).click();
    const addDialog = page.getByRole("dialog", { name: "Add New Client" });
    await expect(addDialog).toBeVisible();

    await addDialog.getByRole("button", { name: "Open Petitioner Birthdate calendar" }).click();
    const addCal = addDialog.getByRole("dialog", { name: "Petitioner Birthdate calendar" });
    await expect(addCal).toBeVisible();

    // Switch to Year view, page back to 1984-1995, pick 1988 -> August -> 14
    await addCal.getByRole("button", { name: "Choose year" }).click();
    await page.screenshot({ path: "test-results/calendar-years-dark.png" });
    while (!(await addCal.getByRole("button", { name: "1988", exact: true }).isVisible())) {
      await addCal.getByRole("button", { name: "Previous 12 years" }).click();
    }
    await addCal.getByRole("button", { name: "1988", exact: true }).click();
    await expect(addCal.getByRole("button", { name: "August", exact: true })).toBeVisible();
    await addCal.getByRole("button", { name: "August", exact: true }).click();
    await page.screenshot({ path: "test-results/calendar-days-dark.png" });
    await addCal.getByRole("button", { name: "August 14, 1988" }).click();

    await expect(addCal).toBeHidden();
    await expect(addDialog.locator("#client-petitionerBirthdate")).toHaveValue("1988-08-14");
    await expect(addDialog.locator("#petitioner-age")).not.toHaveValue("");

    // Pressing Escape with calendar open closes ONLY the calendar, not the Add New Client dialog
    await addDialog.getByRole("button", { name: "Open Respondent Birthdate calendar" }).click();
    const respCal = addDialog.getByRole("dialog", { name: "Respondent Birthdate calendar" });
    await expect(respCal).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(respCal).toBeHidden();
    await expect(addDialog).toBeVisible();

    await addDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(addDialog).toBeHidden();

    // 2. Client Detail: Edit Client, Session Dates, and Procedures / Requirements
    await page.goto(`/clients/${client.id}`);

    // Edit Client calendar
    await page.getByRole("button", { name: "Edit client" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit client information" });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole("button", { name: "Open Petitioner Birthdate calendar" }).click();
    const editCal = editDialog.getByRole("dialog", { name: "Petitioner Birthdate calendar" });
    await expect(editCal).toBeVisible();
    await editCal.getByRole("button", { name: "Choose month" }).click();
    await editCal.getByRole("button", { name: "March", exact: true }).click();
    await editCal.getByRole("button", { name: "March 10, 1990" }).click();
    await expect(editDialog.locator("#edit-petitionerBirthdate")).toHaveValue("1990-03-10");
    await editDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(editDialog).toBeHidden();

    // Switch to Light theme to verify light-mode calendar visuals & Sessions/Procedures
    await page.getByRole("button", { name: "Switch to light theme" }).first().click();
    await expect(page.locator('html[data-theme="light"]')).toHaveCount(1);

    // Session Dates calendar
    const sessionSection = page.getByRole("region", { name: "Session Dates" });
    await sessionSection.getByRole("button", { name: "Add Session" }).click();
    const sessionDialog = page.getByRole("dialog", { name: "Add Session" });
    await expect(sessionDialog).toBeVisible();
    await sessionDialog.getByRole("button", { name: "Open Session calendar" }).click();
    const sessionCal = sessionDialog.getByRole("dialog", { name: "Session calendar" });
    await expect(sessionCal).toBeVisible();
    await sessionCal.getByRole("button", { name: "Choose year" }).click();
    await sessionCal.getByRole("button", { name: "2026", exact: true }).click();
    await sessionCal.getByRole("button", { name: "December", exact: true }).click();
    await page.screenshot({ path: "test-results/calendar-days-light.png" });
    await sessionCal.getByRole("button", { name: "December 15, 2026" }).click();
    await expect(sessionDialog.locator("#client-session-date")).toHaveValue("2026-12-15");
    await sessionDialog.getByRole("button", { name: "Save" }).click();
    await expect(sessionSection.getByText("December 15, 2026")).toBeVisible({ timeout: 30_000 });

    // Procedures / Requirements Date Created calendar
    const procSection = page.getByRole("region", { name: "Procedures / Requirements" });
    const batteryRow = procSection.locator("tr").filter({ hasText: "Battery of Exams" });
    await batteryRow.getByRole("button", { name: "Open Battery of Exams calendar" }).click();
    const procCal = page.getByRole("dialog", { name: "Battery of Exams calendar" });
    await expect(procCal).toBeVisible();
    await procCal.getByRole("button", { name: "Choose month" }).click();
    await page.screenshot({ path: "test-results/calendar-months-light.png" });
    await procCal.getByRole("button", { name: "November", exact: true }).click();
    await procCal.getByRole("button", { name: "November 20," }).click();
    await expect(batteryRow.getByLabel("Date created for Battery of Exams")).toHaveValue(/^\d{4}-11-20$/);

    await page.reload();
    await expect(
      page.getByRole("region", { name: "Procedures / Requirements" }).locator("tr").filter({ hasText: "Battery of Exams" }).getByLabel("Date created for Battery of Exams"),
    ).toHaveValue(/^\d{4}-11-20$/);
  } finally {
    await db.from("clients").update({ is_archived: true }).eq("id", client.id);
    await db.from("profiles").update({ status: "disabled" }).eq("id", adminId);
  }
});
