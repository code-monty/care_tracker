import { afterEach, describe, expect, it, vi } from "vitest";
import { addClientSchema, ageFromBirthdate, birthdateAllowsAgeOne, clientFieldSchemas, editClientSchema, editedBirthdateIsAllowed, editedBirthplaceIsAllowed, latestBirthdateForAgeOne } from "./client";

afterEach(() => vi.useRealTimers());

describe("client minimum age", () => {
  it("changes from zero to one at the first Manila birthday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-08T15:30:00Z")); // November 8, 11:30 PM Manila
    expect(clientFieldSchemas.petitionerBirthdate.safeParse("2025-11-09").success).toBe(false);
    expect(clientFieldSchemas.respondentBirthdate.safeParse("2025-11-09").success).toBe(false);
    vi.setSystemTime(new Date("2026-11-08T16:30:00Z")); // November 9, 12:30 AM Manila
    expect(clientFieldSchemas.petitionerBirthdate.safeParse("2025-11-09").success).toBe(true);
    expect(clientFieldSchemas.respondentBirthdate.safeParse("2025-11-10").success).toBe(false);
    expect(ageFromBirthdate("2025-11-10")).toBe(0);
    expect(latestBirthdateForAgeOne()).toBe("2025-11-09");
  });

  it("keeps an unchanged legacy birthdate but rejects a changed age-zero date", () => {
    expect(editedBirthdateIsAllowed("2025-11-10", "2025-11-10", "2026-11-09")).toBe(true);
    expect(editedBirthdateIsAllowed("2025-11-10", "1990-01-01", "2026-11-09")).toBe(false);
    expect(editedBirthdateIsAllowed("2025-11-09", "1990-01-01", "2026-11-09")).toBe(true);
    expect(birthdateAllowsAgeOne("2025-11-08", "2026-11-09")).toBe(true);
  });

  it("uses the same birthday boundary around leap days", () => {
    expect(latestBirthdateForAgeOne("2028-02-29")).toBe("2027-02-28");
    expect(birthdateAllowsAgeOne("2027-03-01", "2028-02-29")).toBe(false);
    expect(birthdateAllowsAgeOne("2027-02-28", "2028-02-29")).toBe(true);
    expect(birthdateAllowsAgeOne("2024-02-29", "2025-02-28")).toBe(false);
    expect(birthdateAllowsAgeOne("2024-02-29", "2025-03-01")).toBe(true);
  });
});

describe("client birthplace and facebook account", () => {
  const baseClient = {
    petitionerName: "Fake Petitioner",
    petitionerBirthdate: "1990-01-01",
    petitionerSex: "Male",
    petitionerBirthplace: "Mandaluyong City",
    petitionerContact: "0912-345-6789",
    petitionerEmail: "petitioner@example.test",
    petitionerFacebook: "",
    petitionerAddress: "Fake address",
    attorneyName: "Fake Attorney",
    attorneyContact: "0912-345-6789",
    attorneyEmail: "attorney@example.test",
    respondentName: "Fake Respondent",
    respondentBirthdate: "1991-01-01",
    respondentSex: "Female",
    respondentBirthplace: "Quezon City",
    respondentContact: "0912-345-6789",
    respondentEmail: "respondent@example.test",
    respondentFacebook: "  https://facebook.com/fake.respondent  ",
    respondentAddress: "Fake address",
  };

  it("requires birthplace on add and normalizes optional facebook account", () => {
    const parsed = addClientSchema.parse(baseClient);
    expect(parsed.petitionerBirthplace).toBe("Mandaluyong City");
    expect(parsed.petitionerFacebook).toBeNull();
    expect(parsed.respondentFacebook).toBe("https://facebook.com/fake.respondent");

    expect(addClientSchema.safeParse({ ...baseClient, petitionerBirthplace: "   " }).success).toBe(false);
    expect(addClientSchema.safeParse({ ...baseClient, respondentBirthplace: "" }).success).toBe(false);
    expect(clientFieldSchemas.petitionerBirthplace.safeParse("A".repeat(201)).success).toBe(false);
    expect(clientFieldSchemas.petitionerFacebook.safeParse("A".repeat(201)).success).toBe(false);
  });

  it("preserves legacy null birthplace on edit while blocking clearing a recorded birthplace", () => {
    expect(editedBirthplaceIsAllowed(null, null)).toBe(true);
    expect(editedBirthplaceIsAllowed("", null)).toBe(true);
    expect(editedBirthplaceIsAllowed("Pasig City", null)).toBe(true);
    expect(editedBirthplaceIsAllowed(null, "Manila")).toBe(false);
    expect(editedBirthplaceIsAllowed("   ", "Manila")).toBe(false);
    expect(editedBirthplaceIsAllowed("Makati City", "Manila")).toBe(true);

    const legacyEdit = editClientSchema.parse({ ...baseClient, petitionerBirthplace: "", respondentBirthplace: null });
    expect(legacyEdit.petitionerBirthplace).toBeNull();
    expect(legacyEdit.respondentBirthplace).toBeNull();
  });
});
