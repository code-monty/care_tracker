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

test("Appointments defaults to All dates and Existing Attorney dropdown aligns centered over Select attorney in Add & Edit Client", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const env = readLocalEnv();
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
    throw new Error("Local Supabase required");
  }
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const adminEmail = `atty-pos-admin-${suffix}@example.test`;
  const password = `Test-${randomUUID()}-aA1!`;

  const created = await db.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
  if (created.error || !created.data.user) throw created.error ?? new Error("Unable to create admin user");
  const adminId = created.data.user.id;
  await db.from("profiles").update({ full_name: `Fake Pos Admin ${suffix}`, role: "admin", status: "active" }).eq("id", adminId);

  const attorneyName = `Fake Aligned Attorney ${suffix}`;
  const { data: attorney, error: attorneyError } = await db
    .from("attorneys")
    .insert({ full_name: attorneyName, contact_no: "0912-345-6789", email: `aligned-${suffix}@example.test` })
    .select("id")
    .single();
  if (attorneyError || !attorney) throw attorneyError ?? new Error("Unable to seed attorney");

  const { data: client, error: clientError } = await db
    .from("clients")
    .insert({
      full_name: `Fake Pos Client ${suffix}`,
      birthdate: "1990-01-01",
      sex: "Male",
      birthplace: "Manila",
      contact_no: "0912-345-6789",
      email: `pos-client-${suffix}@example.test`,
      address: "Fake address",
      attorney_id: attorney.id,
      created_by: adminId,
    })
    .select("id")
    .single();
  if (clientError || !client) throw clientError ?? new Error("Unable to seed client");

  const { error: respondentError } = await db.from("respondents").insert({
    client_id: client.id,
    full_name: `Fake Pos Respondent ${suffix}`,
    birthdate: "1991-01-01",
    sex: "Female",
    birthplace: "Quezon City",
    contact_no: "0912-345-6789",
    email: `pos-resp-${suffix}@example.test`,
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

    // 1. Appointments default filter is "all" (All dates)
    await page.goto("/appointments");
    const dateSelect = page.getByRole("combobox", { name: "Filter by date" });
    await expect(dateSelect).toHaveValue("all");
    await expect(dateSelect.locator("option:checked")).toHaveText("All dates");

    // 2. Add New Client -> Existing Attorney dropdown alignment
    await page.goto("/clients");
    await page.getByRole("button", { name: "Add Clients" }).click();
    const addDialog = page.getByRole("dialog", { name: "Add New Client" });
    await addDialog.getByRole("button", { name: "Existing Attorney" }).click();
    const addSearch = addDialog.getByRole("combobox", { name: "Select attorney" });
    await addSearch.fill(attorneyName);
    const addList = addDialog.getByRole("listbox", { name: "Select attorney matches" });
    await expect(addList.getByRole("option", { name: new RegExp(attorneyName) })).toBeVisible({ timeout: 15_000 });

    const addSearchBox = await addSearch.locator("..").boundingBox();
    const addListBox = await addList.boundingBox();
    const addDialogBox = await addDialog.boundingBox();
    expect(addSearchBox && addListBox && addDialogBox).toBeTruthy();
    expect(Math.abs(addListBox!.x - addSearchBox!.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(addListBox!.width - addSearchBox!.width)).toBeLessThanOrEqual(2);
    expect(addListBox!.x).toBeGreaterThan(addDialogBox!.x);
    expect(addListBox!.x + addListBox!.width).toBeLessThan(addDialogBox!.x + addDialogBox!.width);
    expect(addListBox!.y + addListBox!.height).toBeLessThanOrEqual(addSearchBox!.y);
    await page.screenshot({ path: "test-results/existing-attorney-add-dark.png" });

    await addDialog.getByRole("button", { name: "Close Add New Client" }).click();

    // 3. Edit client information -> Existing Attorney dropdown alignment
    await page.goto(`/clients/${client.id}`);
    await expect(page.getByText("Battery of Exams")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Edit client" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit client information" });
    await editDialog.getByRole("button", { name: "Existing Attorney" }).click();
    const editSearch = editDialog.getByRole("combobox", { name: "Select attorney" });
    await editSearch.fill(attorneyName);
    const editList = editDialog.getByRole("listbox", { name: "Select attorney matches" });
    await expect(editList.getByRole("option", { name: new RegExp(attorneyName) })).toBeVisible({ timeout: 15_000 });

    const editSearchBox = await editSearch.locator("..").boundingBox();
    const editListBox = await editList.boundingBox();
    const editDialogBox = await editDialog.boundingBox();
    expect(editSearchBox && editListBox && editDialogBox).toBeTruthy();
    expect(Math.abs(editListBox!.x - editSearchBox!.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(editListBox!.width - editSearchBox!.width)).toBeLessThanOrEqual(2);
    expect(editListBox!.x).toBeGreaterThan(editDialogBox!.x);
    expect(editListBox!.x + editListBox!.width).toBeLessThan(editDialogBox!.x + editDialogBox!.width);
    expect(editListBox!.y + editListBox!.height).toBeLessThanOrEqual(editSearchBox!.y);
    await page.screenshot({ path: "test-results/existing-attorney-edit-dark.png" });
  } finally {
    await db.from("clients").update({ is_archived: true }).eq("id", client.id);
    await db.from("attorneys").update({ is_archived: true }).eq("id", attorney.id);
    await db.from("profiles").update({ status: "disabled" }).eq("id", adminId);
  }
});
