import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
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
    throw new Error("Client birthplace/facebook E2E requires local Supabase");
  }
  return values;
}

test("birthplace is required on add, facebook is optional, and both persist across edits and reload", async ({ page }) => {
  test.setTimeout(180_000);
  const env = localEnvironment();
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const suffix = randomUUID().slice(0, 8);
  const email = `bp-fb-${suffix}@example.test`;
  const password = `Test-${randomUUID()}-aA1!`;
  const clientName = `Fake BP Client ${suffix}`;

  const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (createError || !created.user) throw createError ?? new Error("Unable to create test user");

  try {
    const { error: activateError } = await admin.from("profiles").update({ role: "secretary", status: "active" }).eq("id", created.user.id);
    if (activateError) throw activateError;

    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign In to Portal" }).click();
    await expect(page).toHaveURL(/\/(mfa|dashboard)/, { timeout: 30_000 });
    const payload = Buffer.from(JSON.stringify({ userId: created.user.id, verifiedAt: Date.now() })).toString("base64url");
    const signature = createHmac("sha256", env.STEP_UP_SECRET).update(payload).digest("hex");
    await page.context().addCookies([{ name: "step_up", value: `${payload}.${signature}`, url: "http://localhost:3000", httpOnly: true, sameSite: "Lax" }]);

    await page.goto("/clients");
    await page.getByRole("button", { name: "Add Clients" }).click();
    await page.locator("#client-petitionerName").fill(clientName);
    await page.locator("#client-petitionerBirthdate").fill("1990-01-01");
    await page.locator("#client-petitionerSex").selectOption("Male");
    await page.locator("#client-petitionerContact").fill("0912-345-6789");
    await page.locator("#client-petitionerEmail").fill(`petitioner-${suffix}@example.test`);
    await page.locator("#client-petitionerFacebook").fill("Fake Petitioner FB");
    await page.locator("#client-petitionerAddress").fill("Fake address");

    await page.locator("#client-respondentName").fill(`Fake Respondent ${suffix}`);
    await page.locator("#client-respondentBirthdate").fill("1991-01-01");
    await page.locator("#client-respondentSex").selectOption("Female");
    await page.locator("#client-respondentBirthplace").fill("Quezon City");
    await page.locator("#client-respondentContact").fill("0912-345-6789");
    await page.locator("#client-respondentEmail").fill(`respondent-${suffix}@example.test`);
    await page.locator("#client-respondentAddress").fill("Fake address");

    await page.locator("#client-attorneyName").fill(`Fake Attorney ${suffix}`);
    await page.locator("#client-attorneyContact").fill("0912-345-6789");
    await page.locator("#client-attorneyEmail").fill(`attorney-${suffix}@example.test`);

    // Missing petitioner birthplace should block save and focus the field.
    await page.getByRole("button", { name: "Save Client" }).click();
    await expect(page.getByRole("dialog", { name: "Add New Client" }).getByRole("alert")).toContainText("Check the highlighted fields");
    await expect(page.locator("#client-petitionerBirthplace")).toBeFocused();

    await page.locator("#client-petitionerBirthplace").fill("Mandaluyong City");
    await page.getByRole("button", { name: "Save Client" }).click();
    await expect(page.getByRole("dialog", { name: "Add New Client" })).toBeHidden({ timeout: 30_000 });

    await page.getByRole("searchbox", { name: "Search clients or attorneys" }).fill(clientName);
    await page.getByRole("row", { name: new RegExp(clientName) }).getByRole("link", { name: "View Details" }).click();
    await expect(page).toHaveURL(/\/clients\/[0-9a-f-]+$/, { timeout: 30_000 });

    const petitionerSection = page.locator('section[aria-labelledby="petitioner-details-heading"]');
    const respondentSection = page.locator('section[aria-labelledby="respondent-details-heading"]');
    await expect(petitionerSection).toContainText("Mandaluyong City");
    await expect(petitionerSection).toContainText("Fake Petitioner FB");
    await expect(respondentSection).toContainText("Quezon City");
    await expect(respondentSection).toContainText("Not provided");

    await page.reload();
    await expect(petitionerSection).toContainText("Mandaluyong City");
    await expect(petitionerSection).toContainText("Fake Petitioner FB");
    await expect(respondentSection).toContainText("Quezon City");
    await expect(respondentSection).toContainText("Not provided");

    await page.getByRole("button", { name: "Edit client" }).click();
    const edit = page.getByRole("dialog", { name: "Edit client information" });
    await edit.locator("#edit-petitionerBirthplace").fill("");
    await expect(edit.locator("#edit-petitionerBirthplace-error")).toContainText("This field is required");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect(edit).toBeVisible();

    await edit.locator("#edit-petitionerBirthplace").fill("Pasig City");
    await edit.locator("#edit-petitionerFacebook").fill("");
    await edit.locator("#edit-respondentBirthplace").fill("Makati City");
    await edit.locator("#edit-respondentFacebook").fill("https://facebook.com/fake.resp");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect(edit).toBeHidden({ timeout: 30_000 });

    await expect(petitionerSection).toContainText("Pasig City");
    await expect(petitionerSection).toContainText("Not provided");
    await expect(respondentSection).toContainText("Makati City");
    await expect(respondentSection).toContainText("https://facebook.com/fake.resp");

    await page.reload();
    await expect(petitionerSection).toContainText("Pasig City");
    await expect(petitionerSection).toContainText("Not provided");
    await expect(respondentSection).toContainText("Makati City");
    await expect(respondentSection).toContainText("https://facebook.com/fake.resp");
  } finally {
    const { error: archiveError } = await admin.from("clients").update({ is_archived: true }).eq("full_name", clientName);
    if (archiveError) throw archiveError;
    const { error: disableError } = await admin.from("profiles").update({ status: "disabled" }).eq("id", created.user.id);
    if (disableError) throw disableError;
  }
});
