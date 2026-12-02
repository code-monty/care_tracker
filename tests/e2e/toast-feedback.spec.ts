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

    await page.getByRole("button", { name: "Archive client" }).click();
    await page.getByRole("dialog", { name: "Archive client" }).getByRole("button", { name: "Archive client" }).click();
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

async function expectToast(page: Page, text: string) {
  const toast = page.getByRole("status").filter({ hasText: text }).last();
  await expect(toast).toBeVisible({ timeout: 30_000 });
  const animationName = await toast.evaluate((el) => getComputedStyle(el).animationName);
  expect(animationName).not.toBe("none");
  await toast.getByRole("button", { name: "Dismiss notification" }).click({ force: true });
  await expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(0);
}

test("animated pop-up toast appears for remaining client, attorney, users, and activity log tasks", async ({ page }) => {
  test.setTimeout(180_000);
  const env = localEnvironment();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const password = `Test-${randomUUID()}-aA1!`;
  const adminEmail = `toast-all-admin-${suffix}@example.test`;
  const createdUserEmail = `toast-all-user-${suffix}@example.test`;
  const pendingUserEmail = `toast-all-pending-${suffix}@example.test`;
  const clientName = `Fake Toast All Client ${suffix}`;
  const attorneyName = `Fake Toast All Attorney ${suffix}`;
  const editedAttorneyName = `Fake Toast All Attorney Edited ${suffix}`;
  const createdUsers: string[] = [];
  let clientId: string | undefined;
  let attorneyId: string | undefined;

  try {
    const { data: adminAuth, error: adminErr } = await db.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
    if (adminErr || !adminAuth.user) throw adminErr ?? new Error("Unable to create admin user");
    const adminId = adminAuth.user.id;
    createdUsers.push(adminId);
    const { error: adminProfileErr } = await db.from("profiles").update({ role: "admin", status: "active" }).eq("id", adminId);
    if (adminProfileErr) throw adminProfileErr;

    const { data: pendingAuth, error: pendingErr } = await db.auth.admin.createUser({ email: pendingUserEmail, password, email_confirm: true });
    if (pendingErr || !pendingAuth.user) throw pendingErr ?? new Error("Unable to create pending user");
    createdUsers.push(pendingAuth.user.id);

    const { data: attorney, error: attorneyErr } = await db
      .from("attorneys")
      .insert({ full_name: attorneyName, contact_no: "0912-345-6789", email: `toast-all-atty-${suffix}@example.test` })
      .select("id")
      .single();
    if (attorneyErr || !attorney) throw attorneyErr ?? new Error("Unable to create attorney");
    attorneyId = attorney.id;

    const { data: client, error: clientErr } = await db
      .from("clients")
      .insert({
        full_name: clientName,
        birthdate: "1990-01-01",
        sex: "Female",
        birthplace: "Manila",
        contact_no: "0912-345-6789",
        email: `toast-all-p-${suffix}@example.test`,
        address: "Fake address",
        attorney_id: attorneyId,
        created_by: adminId,
      })
      .select("id")
      .single();
    if (clientErr || !client) throw clientErr ?? new Error("Unable to create client");
    clientId = client.id;

    const { error: respErr } = await db.from("respondents").insert({
      client_id: clientId,
      full_name: `Fake Toast All Resp ${suffix}`,
      birthdate: "1991-01-01",
      sex: "Male",
      birthplace: "Quezon City",
      contact_no: "0912-345-6789",
      email: `toast-all-r-${suffix}@example.test`,
      address: "Fake address",
    });
    if (respErr) throw respErr;

    await signInAs(page, env, adminId, adminEmail, password);

    // 1. Remaining Client Detail actions: status, sessions, procedures, notes, and restore
    await page.goto(`/clients/${clientId}`);
    await page.getByLabel("Client status").selectOption("Inactive");
    await expectToast(page, "Client status updated successfully.");

    const sessionSection = page.getByRole("region", { name: "Session Dates" });
    await sessionSection.getByRole("button", { name: "Add Session" }).click();
    const sessionDialog = page.getByRole("dialog", { name: "Add Session" });
    await sessionDialog.getByLabel("Date").fill("2026-12-10");
    await sessionDialog.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Session date added successfully.");

    await sessionSection.getByRole("button", { name: "Edit 1st Session" }).click();
    const editSessionDialog = page.getByRole("dialog", { name: "Edit Session" });
    await editSessionDialog.getByLabel("Date").fill("2026-12-11");
    await editSessionDialog.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Session date updated successfully.");

    await sessionSection.getByRole("button", { name: "Delete 1st Session" }).click();
    await page.getByRole("dialog", { name: "Delete session date" }).getByRole("button", { name: "Delete session" }).click();
    await expectToast(page, "Session date deleted.");

    const procSection = page.getByRole("region", { name: "Procedures / Requirements" });
    const batteryRow = procSection.locator("tr").filter({ hasText: "Battery of Exams" });
    await batteryRow.getByLabel("Date created for Battery of Exams").fill("2026-12-01");
    await expectToast(page, "Procedure date updated successfully.");
    await batteryRow.getByRole("checkbox", { name: "Mark Battery of Exams completed" }).click();
    await expectToast(page, "Procedure marked as completed.");
    await batteryRow.getByRole("checkbox", { name: "Mark Battery of Exams completed" }).click();
    await expectToast(page, "Procedure marked as incomplete.");

    await batteryRow.getByRole("button", { name: "Add note" }).click();
    await batteryRow.getByRole("textbox", { name: "Note for Battery of Exams" }).fill(`Fake proc toast note ${suffix}`);
    await batteryRow.getByRole("button", { name: "Save note" }).click();
    await expectToast(page, "Procedure note added successfully.");

    const procNoteCard = batteryRow.locator("article").filter({ hasText: `Fake proc toast note ${suffix}` });
    await procNoteCard.getByRole("button", { name: "Pin note" }).click();
    await expectToast(page, "Procedure note pinned.");
    await procNoteCard.getByRole("button", { name: "Unpin note" }).click();
    await expectToast(page, "Procedure note unpinned.");
    await procNoteCard.getByRole("button", { name: "Edit note" }).click();
    await batteryRow.getByRole("textbox", { name: "Edit note" }).fill(`Fake proc toast note edited ${suffix}`);
    await batteryRow.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Procedure note updated successfully.");
    await batteryRow.locator("article").filter({ hasText: `Fake proc toast note edited ${suffix}` }).getByRole("button", { name: "Delete note" }).click();
    await page.getByRole("dialog", { name: "Delete procedure note" }).getByRole("button", { name: "Delete note" }).click();
    await expectToast(page, "Procedure note deleted.");

    const clientNotes = page.getByRole("region", { name: "Notes" });
    await clientNotes.getByRole("button", { name: "Add Note" }).click();
    await clientNotes.getByRole("textbox", { name: "Note", exact: true }).fill(`Fake client note ${suffix}`);
    await clientNotes.getByRole("button", { name: "Save note" }).click();
    await expectToast(page, "Note added successfully.");

    const clientNoteCard = clientNotes.locator("article").first();
    await expect(clientNoteCard).toContainText(`Fake client note ${suffix}`);
    await clientNoteCard.getByRole("button", { name: "Pin note" }).click();
    await expectToast(page, "Note pinned.");
    await clientNoteCard.getByRole("button", { name: "Unpin note" }).click();
    await expectToast(page, "Note unpinned.");
    await clientNoteCard.getByRole("button", { name: /Reply to note by/ }).click();
    await clientNoteCard.getByRole("textbox", { name: "Reply", exact: true }).fill(`Fake client reply ${suffix}`);
    await clientNoteCard.getByRole("button", { name: "Save reply" }).click();
    await expectToast(page, "Reply added successfully.");
    await clientNoteCard.getByRole("button", { name: "Edit reply" }).click();
    await clientNoteCard.getByRole("textbox", { name: "Edit reply", exact: true }).fill(`Fake client reply edited ${suffix}`);
    await clientNoteCard.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Reply updated successfully.");
    await clientNoteCard.getByRole("button", { name: "Delete reply" }).click();
    await page.getByRole("dialog", { name: "Delete reply" }).getByRole("button", { name: "Delete reply" }).click();
    await expectToast(page, "Reply deleted.");
    await clientNoteCard.getByRole("button", { name: "Edit note" }).click();
    await clientNoteCard.getByRole("textbox", { name: "Edit note", exact: true }).fill(`Fake client note edited ${suffix}`);
    await clientNoteCard.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Note updated successfully.");
    await clientNoteCard.getByRole("button", { name: "Delete note" }).click();
    await page.getByRole("dialog", { name: "Delete note" }).getByRole("button", { name: "Delete note" }).click();
    await expectToast(page, "Note deleted.");

    // Archive and restore client
    await page.getByRole("button", { name: "Archive client" }).click();
    await page.getByRole("dialog", { name: "Archive client" }).getByRole("button", { name: "Archive client" }).click();
    await expect(page).toHaveURL(/\/clients$/, { timeout: 30_000 });
    await expectToast(page, "Client archived.");

    await page.goto("/clients/archived");
    await page.getByRole("row").filter({ hasText: clientName }).getByRole("button", { name: "Restore" }).click();
    await expectToast(page, "Client restored successfully.");

    // 2. Attorney actions: edit, notes, archive (persisting across redirect), and restore
    await page.goto(`/attorneys/${attorneyId}`);
    await page.getByRole("button", { name: "Edit attorney" }).click();
    const editAttyDialog = page.getByRole("dialog", { name: "Edit attorney information" });
    await editAttyDialog.getByLabel("Full name").fill(editedAttorneyName);
    await editAttyDialog.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Attorney updated successfully.");

    const attyNotes = page.getByRole("region", { name: "Notes" });
    await attyNotes.getByRole("button", { name: "Add Note" }).click();
    await attyNotes.getByRole("textbox", { name: "Note", exact: true }).fill(`Fake attorney note ${suffix}`);
    await attyNotes.getByRole("button", { name: "Save note" }).click();
    await expectToast(page, "Note added successfully.");
    await attyNotes.locator("article").filter({ hasText: `Fake attorney note ${suffix}` }).getByRole("button", { name: "Delete note" }).click();
    await page.getByRole("dialog", { name: "Delete note" }).getByRole("button", { name: "Delete note" }).click();
    await expectToast(page, "Note deleted.");

    // Archive client via DB so attorney has 0 linked clients and can be archived
    await db.from("clients").update({ is_archived: true }).eq("id", clientId);
    await page.reload();
    await page.getByRole("button", { name: "Archive attorney" }).click();
    await page.getByRole("dialog", { name: "Archive attorney" }).getByRole("button", { name: "Archive attorney" }).click();
    await expect(page).toHaveURL(/\/attorneys$/, { timeout: 30_000 });
    await expectToast(page, "Attorney archived.");

    await page.goto("/attorneys/archived");
    await page.getByRole("row").filter({ hasText: editedAttorneyName }).getByRole("button", { name: "Restore" }).click();
    await expectToast(page, "Attorney restored successfully.");

    // 3. Admin Users actions
    await page.goto("/admin/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const addUserDialog = page.getByRole("dialog", { name: "Add user" });
    await addUserDialog.getByLabel("Full name").fill(`Fake Toast User ${suffix}`);
    await addUserDialog.getByLabel("Email address").fill(createdUserEmail);
    await addUserDialog.getByRole("button", { name: "Create user" }).click();
    await expectToast(page, "Account created. A temporary password was sent to the user's registered email.");

    const { data: createdProfile } = await db.from("profiles").select("id").eq("email", createdUserEmail).single();
    if (createdProfile) createdUsers.push(createdProfile.id);

    await page.getByRole("textbox", { name: "Search users" }).fill(createdUserEmail);
    const userRow = page.getByRole("row", { name: new RegExp(createdUserEmail) });
    await userRow.getByRole("button", { name: "Edit" }).click();
    const editUserDialog = page.getByRole("dialog", { name: "Edit user" });
    await editUserDialog.getByLabel("Full name").fill(`Fake Toast User Edited ${suffix}`);
    await editUserDialog.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "User updated successfully.");

    await userRow.getByRole("button", { name: "Reset password" }).click();
    await page.getByRole("dialog", { name: "Reset password" }).getByRole("button", { name: "Reset password" }).click();
    await expectToast(page, "Temporary password sent to the user's registered email.");

    await userRow.getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog", { name: "Deactivate user" }).getByRole("button", { name: "Deactivate" }).click();
    await expectToast(page, "User account deactivated.");

    await userRow.getByRole("button", { name: "Reactivate" }).click();
    await page.getByRole("dialog", { name: "Reactivate user" }).getByRole("button", { name: "Reactivate" }).click();
    await expectToast(page, "User account reactivated.");

    await page.getByRole("textbox", { name: "Search users" }).fill(pendingUserEmail);
    const pendingRow = page.getByRole("row", { name: new RegExp(pendingUserEmail) });
    await pendingRow.getByRole("button", { name: "Approve" }).click();
    await page.getByRole("dialog", { name: "Approve user" }).getByRole("button", { name: "Approve" }).click();
    await expectToast(page, "User account approved.");

    // 4. Activity Logs CSV export
    await page.goto("/admin/logs");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export to CSV" }).click();
    await downloadPromise;
    await expectToast(page, "Activity logs exported successfully.");
  } finally {
    if (clientId) await db.from("clients").delete().eq("id", clientId);
    if (attorneyId) await db.from("attorneys").delete().eq("id", attorneyId);
    for (const userId of createdUsers) {
      await db.from("profiles").update({ status: "disabled" }).eq("id", userId);
    }
  }
});
