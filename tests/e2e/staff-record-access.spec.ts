import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { TASKS_AND_DEADLINES_ENABLED } from "../../lib/config/features";

test("Staff can view records and submit only an assigned task", async ({ page }) => {
  test.setTimeout(120_000);
  const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((line) => /^[A-Z_]+=/.test(line)).map((line) => { const index = line.indexOf("="); return [line.slice(0, index), line.slice(index + 1).replace(/^['"]|['"]$/g, "")]; }));
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new Error("Staff E2E requires local Supabase");
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const password = `Test-${randomUUID()}-aA1!`;
  const email = `staff-access-${suffix}@example.test`;
  const staff = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  const other = await admin.auth.admin.createUser({ email: `other-staff-${suffix}@example.test`, password, email_confirm: true });
  if (staff.error || !staff.data.user || other.error || !other.data.user) throw staff.error ?? other.error ?? new Error("Staff fixture failed");
  const staffId = staff.data.user.id;
  const otherId = other.data.user.id;
  const attorneyId = randomUUID();
  const clientId = randomUUID();
  const myTaskId = randomUUID();
  const otherTaskId = randomUUID();
  const clientName = `Fake Staff Client ${suffix}`;
  const myTask = `Fake My Task ${suffix}`;
  const otherTask = `Fake Other Task ${suffix}`;
  try {
    const { error: profilesError } = await admin.from("profiles").update({ role: "staff", status: "active", full_name: `Fake Staff ${suffix}` }).in("id", [staffId, otherId]);
    if (profilesError) throw profilesError;
    const { error: attorneyError } = await admin.from("attorneys").insert({ id: attorneyId, full_name: `Fake Lawyer ${suffix}`, contact_no: "0912-345-6789", email: `lawyer-${suffix}@example.test` });
    if (attorneyError) throw attorneyError;
    const { error: clientError } = await admin.from("clients").insert({ id: clientId, full_name: clientName, birthdate: "1990-01-01", sex: "Female", birthplace: "Manila", contact_no: "0912-345-6789", email: `client-${suffix}@example.test`, address: "Fake address", attorney_id: attorneyId, created_by: staffId });
    if (clientError) throw clientError;
    const { error: respondentError } = await admin.from("respondents").insert({ client_id: clientId, full_name: `Fake Respondent ${suffix}`, birthdate: "1991-01-01", sex: "Male", birthplace: "Quezon City", contact_no: "0912-345-6789", email: `respondent-${suffix}@example.test`, address: "Fake address" });
    if (respondentError) throw respondentError;
    const { error: tasksError } = await admin.from("tasks").insert([
      { id: myTaskId, client_id: clientId, title: myTask, assigned_to: staffId, due_date: "2026-11-01", created_by: staffId },
      { id: otherTaskId, client_id: clientId, title: otherTask, assigned_to: otherId, due_date: "2026-11-01", created_by: staffId },
    ]);
    if (tasksError) throw tasksError;

    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign In to Portal" }).click();
    await expect(page).toHaveURL(/\/(mfa|dashboard)/, { timeout: 30_000 });
    const payload = Buffer.from(JSON.stringify({ userId: staffId, verifiedAt: Date.now() })).toString("base64url");
    const signature = createHmac("sha256", env.STEP_UP_SECRET).update(payload).digest("hex");
    await page.context().addCookies([{ name: "step_up", value: `${payload}.${signature}`, url: "http://localhost:3000", httpOnly: true, sameSite: "Lax" }]);

    await page.goto("/clients");
    await page.getByRole("searchbox", { name: "Search clients or attorneys" }).fill(clientName);
    await expect(page.getByText(clientName)).toBeVisible();
    await expect(page.getByRole("button", { name: "Add Clients" })).toHaveCount(0);
    await page.goto(`/clients/${clientId}`);
    await expect(page.getByText(clientName).first()).toBeVisible();
    await expect(page.getByLabel("Client status")).toHaveCount(0);
    if (TASKS_AND_DEADLINES_ENABLED) {
      await expect(page.getByRole("link", { name: "View Deadlines" })).toBeVisible();
    } else {
      await expect(page.getByRole("heading", { name: "Tasks / Assignments" })).toHaveCount(0);
    }
    await page.goto("/attorneys");
    await page.getByRole("searchbox", { name: "Search attorneys" }).fill(`Fake Lawyer ${suffix}`);
    await expect(page.getByText(`Fake Lawyer ${suffix}`)).toBeVisible();
    await page.goto("/appointments");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("button", { name: "Add Appointment" })).toHaveCount(0);

    if (TASKS_AND_DEADLINES_ENABLED) {
      await page.goto(`/deadlines?client=${clientId}`);
      await expect(page.getByRole("button", { name: "Add Task" })).toHaveCount(0);
      const mine = page.getByRole("row", { name: new RegExp(myTask) });
      const others = page.getByRole("row", { name: new RegExp(otherTask) });
      await expect(mine.getByRole("button", { name: "Submit for approval" })).toBeVisible();
      await expect(others).toHaveCount(0);
      await expect(page.getByText(/Showing 1.*of 1 tasks/)).toBeVisible();
      await expect(page.getByRole("button", { name: `Edit ${myTask}` })).toHaveCount(0);
      await mine.getByRole("button", { name: "Submit for approval" }).click();
      await page.getByRole("dialog", { name: "Submit task for approval" }).getByRole("button", { name: "Submit for approval" }).click();
      await expect(page.getByRole("row", { name: new RegExp(myTask) }).getByText("Awaiting approval")).toBeVisible();
      const { data: submitted } = await admin.from("tasks").select("status").eq("id", myTaskId).single();
      expect(submitted?.status).toBe("awaiting_approval");
      const { data: open } = await admin.from("tasks").select("status").eq("id", otherTaskId).single();
      expect(open?.status).toBe("open");
    } else {
      await page.goto(`/deadlines?client=${clientId}`);
      await expect(page).toHaveURL(/\/dashboard/);
    }
  } finally {
    await admin.from("clients").update({ is_archived: true }).eq("id", clientId);
    await admin.from("profiles").update({ status: "disabled" }).in("id", [staffId, otherId]);
  }
});
