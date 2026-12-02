import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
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
    throw new Error("Toast E2E requires local Supabase");
  }
  return values;
}

async function signInAs(page: Page, env: Record<string, string>, userId: string, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In to Portal" }).click();
  await expect(page).toHaveURL(/\/(mfa|dashboard)/, { timeout: 30_000 });
  const payload = Buffer.from(JSON.stringify({ userId, verifiedAt: Date.now() })).toString("base64url");
  const signature = createHmac("sha256", env.STEP_UP_SECRET).update(payload).digest("hex");
  await page.context().addCookies([
    { name: "step_up", value: `${payload}.${signature}`, url: "http://localhost:3000", httpOnly: true, sameSite: "Lax" },
  ]);
}

test("animated pop-up toast appears for client and appointment actions", async ({ page }) => {
  test.setTimeout(180_000);
  const env = localEnvironment();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const password = `Test-${randomUUID()}-aA1!`;
  const clientName = `Fake Toast Client ${suffix}`;
  const guestName = `Fake Toast Guest ${suffix}`;
  const date = `20${String(50 + (parseInt(suffix.slice(0, 2), 16) % 40))}-${String(1 + (parseInt(suffix.slice(2, 4), 16) % 12)).padStart(2, "0")}-15`;
  const createdUsers: string[] = [];

  try {
    const adminEmail = `toast-admin-${suffix}@example.test`;
    const { data: adminAuth, error: adminErr } = await db.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
    if (adminErr || !adminAuth.user) throw adminErr ?? new Error("Unable to create admin user");
    createdUsers.push(adminAuth.user.id);
    const { error: adminProfileErr } = await db.from("profiles").update({ role: "admin", status: "active" }).eq("id", adminAuth.user.id);
    if (adminProfileErr) throw adminProfileErr;

    const secEmail = `toast-sec-${suffix}@example.test`;
    const { data: secAuth, error: secErr } = await db.auth.admin.createUser({ email: secEmail, password, email_confirm: true });
    if (secErr || !secAuth.user) throw secErr ?? new Error("Unable to create secretary user");
    createdUsers.push(secAuth.user.id);
    const { error: secProfileErr } = await db.from("profiles").update({ role: "secretary", status: "active" }).eq("id", secAuth.user.id);
    if (secProfileErr) throw secProfileErr;

    await signInAs(page, env, adminAuth.user.id, adminEmail, password);
    await page.goto("/clients");
    await page.getByRole("button", { name: "Add Clients" }).click();
    await page.locator("#client-petitionerName").fill(clientName);
    await page.locator("#client-petitionerBirthdate").fill("1990-01-01");
    await page.locator("#client-petitionerSex").selectOption("Female");
    await page.locator("#client-petitionerBirthplace").fill("Manila");
    await page.locator("#client-petitionerContact").fill("0912-345-6789");
    await page.locator("#client-petitionerEmail").fill(`toast-p-${suffix}@example.test`);
    await page.locator("#client-petitionerAddress").fill("Fake address");
    await page.locator("#client-respondentName").fill(`Fake Respondent ${suffix}`);
    await page.locator("#client-respondentBirthdate").fill("1991-01-01");
    await page.locator("#client-respondentSex").selectOption("Male");
    await page.locator("#client-respondentBirthplace").fill("Quezon City");
    await page.locator("#client-respondentContact").fill("0912-345-6789");
    await page.locator("#client-respondentEmail").fill(`toast-r-${suffix}@example.test`);
    await page.locator("#client-respondentAddress").fill("Fake address");
    await page.locator("#client-attorneyName").fill(`Fake Attorney ${suffix}`);
    await page.locator("#client-attorneyContact").fill("0912-345-6789");
    await page.locator("#client-attorneyEmail").fill(`toast-a-${suffix}@example.test`);
    await page.getByRole("button", { name: "Save Client" }).click();

    const addClientToast = page.getByRole("status").filter({ hasText: "Client added successfully." });
    await expect(addClientToast).toBeVisible({ timeout: 30_000 });
    const toastStyle = await addClientToast.evaluate((el) => {
      const style = getComputedStyle(el);
      return { animationName: style.animationName, backgroundColor: style.backgroundColor };
    });
    expect(toastStyle.animationName).not.toBe("none");
    expect(toastStyle.backgroundColor).toBe("rgb(255, 255, 255)");
    await addClientToast.getByRole("button", { name: "Dismiss notification" }).click({ force: true });
    await expect(addClientToast).toHaveCount(0);

    await page.getByPlaceholder("Search clients or attorneys").fill(clientName);
    await page.getByRole("link", { name: "View Details" }).first().click();
    await expect(page.getByRole("heading", { name: "Client Information" })).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: "Edit client" }).click();
    await page.locator("#edit-petitionerBirthplace").fill("Makati");
    await page.getByRole("button", { name: "Save changes" }).click();
    const editClientToast = page.getByRole("status").filter({ hasText: "Client updated successfully." });
    await expect(editClientToast).toBeVisible({ timeout: 30_000 });
    await editClientToast.getByRole("button", { name: "Dismiss notification" }).click({ force: true });

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Archive client" }).click();
    await expect(page).toHaveURL(/\/clients$/, { timeout: 30_000 });
    await expect(page.getByRole("status").filter({ hasText: "Client archived." })).toBeVisible({ timeout: 30_000 });

    await signInAs(page, env, secAuth.user.id, secEmail, password);
    await page.goto("/appointments");
    await page.getByRole("button", { name: "Add Appointment", exact: true }).click();
    await page.getByRole("button", { name: "Enter name manually" }).click();
    await page.getByLabel(/Guest name/).fill(guestName);
    await page.getByLabel(/Appointment date/i).fill(date);
    await page.getByLabel(/Appointment time/i).selectOption("09:00");
    await page.getByRole("dialog").getByRole("button", { name: "Add appointment" }).click();

    const addApptToast = page.getByRole("status").filter({ hasText: "Appointment added successfully." });
    await expect(addApptToast).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Appointment saved.")).toHaveCount(0);
    await page.waitForTimeout(4200);
    await expect(addApptToast).toBeVisible();
    await expect(addApptToast).toHaveCount(0, { timeout: 3000 });

    await page.getByLabel("Filter by date").selectOption("all");
    await page.getByPlaceholder("Search client or reason").fill(guestName);
    await page.getByLabel(`More actions for ${guestName}`).first().click();
    await page.getByRole("button", { name: "Edit appointment" }).first().click();
    const editDialog = page.getByRole("dialog", { name: "Edit appointment" });
    await expect(editDialog.getByLabel(/Appointment time/i)).toBeEnabled({ timeout: 15_000 });
    await expect(editDialog.getByLabel(/Appointment time/i)).toHaveValue("09:00", { timeout: 15_000 });
    await editDialog.getByLabel("Status").selectOption("Confirmed");
    await editDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Appointment updated successfully." })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Appointment updated.")).toHaveCount(0);
  } finally {
    await db.from("appointments").delete().eq("guest_name", guestName);
    const { data: clients } = await db.from("clients").select("id, attorney_id").eq("full_name", clientName);
    if (clients?.length) {
      const clientIds = clients.map((c) => c.id);
      const attorneyIds = clients.map((c) => c.attorney_id).filter(Boolean);
      await db.from("clients").delete().in("id", clientIds);
      if (attorneyIds.length) await db.from("attorneys").delete().in("id", attorneyIds);
    }
    for (const userId of createdUsers) {
      await db.auth.admin.deleteUser(userId);
    }
  }
});
