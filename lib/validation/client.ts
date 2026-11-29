import { z } from "zod";

const requiredText = z.string().trim().min(1, "This field is required");
const birthplaceText = z.string().trim().min(1, "This field is required").max(200, "Enter 200 characters or fewer");
const nullableTrimmedText = z.preprocess((value) => {
  if (typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}, z.string().max(200, "Enter 200 characters or fewer").nullable());
const mobile = z.string().trim().regex(/^09\d{2}-?\d{3}-?\d{4}$/, "Use a Philippine mobile number (09XX-XXX-XXXX)");
const email = z.email("Enter a valid email address");
const todayInManila = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const existingBirthdate = z.iso.date().refine((value) => value <= todayInManila(), "Birthdate cannot be in the future");
const newBirthdate = existingBirthdate.refine((value) => birthdateAllowsAgeOne(value), "Age must be at least 1 year old");
export const sexOptions = ["Male", "Female", "Non-Binary", "Prefer not to Say"] as const;
const sex = z.enum(sexOptions);
export type SexOption = z.infer<typeof sex>;

export const clientFieldSchemas = {
  petitionerName: requiredText,
  petitionerBirthdate: newBirthdate,
  petitionerSex: sex,
  petitionerBirthplace: birthplaceText,
  petitionerContact: mobile,
  petitionerEmail: email,
  petitionerFacebook: nullableTrimmedText,
  petitionerAddress: requiredText,
  attorneyName: requiredText,
  attorneyContact: mobile,
  attorneyEmail: email,
  respondentName: requiredText,
  respondentBirthdate: newBirthdate,
  respondentSex: sex,
  respondentBirthplace: birthplaceText,
  respondentContact: mobile,
  respondentEmail: email,
  respondentFacebook: nullableTrimmedText,
  respondentAddress: requiredText,
} as const;

export const addClientSchema = z.object(clientFieldSchemas);
export const editClientSchema = addClientSchema.extend({
  petitionerBirthdate: existingBirthdate,
  respondentBirthdate: existingBirthdate,
  petitionerSex: sex.nullable(),
  respondentSex: sex.nullable(),
  petitionerBirthplace: nullableTrimmedText,
  respondentBirthplace: nullableTrimmedText,
});
export const clientDetailsSchema = editClientSchema.omit({ attorneyName: true, attorneyContact: true, attorneyEmail: true });
export type ClientField = keyof typeof clientFieldSchemas;
export type ClientInput = z.infer<typeof addClientSchema>;
export type EditClientInput = z.infer<typeof editClientSchema>;
export type AttorneyChoice = { mode: "keep" } | { mode: "existing"; attorneyId: string } | { mode: "new" };

export function ageFromBirthdate(birthdateValue: string, today = todayInManila()): number | null {
  if (!z.iso.date().safeParse(birthdateValue).success || birthdateValue > today) return null;
  const [year, month, day] = birthdateValue.split("-").map(Number);
  const [currentYear, currentMonth, currentDay] = today.split("-").map(Number);
  return currentYear - year - (currentMonth < month || (currentMonth === month && currentDay < day) ? 1 : 0);
}

export function birthdateAllowsAgeOne(birthdateValue: string, today = todayInManila()): boolean {
  const age = ageFromBirthdate(birthdateValue, today);
  return age !== null && age >= 1;
}

export function editedBirthdateIsAllowed(birthdateValue: string, storedBirthdate: string, today = todayInManila()): boolean {
  return birthdateValue === storedBirthdate || birthdateAllowsAgeOne(birthdateValue, today);
}

export function editedBirthplaceIsAllowed(birthplaceValue: string | null, storedBirthplace: string | null): boolean {
  return (birthplaceValue !== null && birthplaceValue.trim().length > 0) || storedBirthplace === null;
}

export function latestBirthdateForAgeOne(today = todayInManila()): string {
  const [year, month, day] = today.split("-").map(Number);
  const priorYear = year - 1;
  const lastDayOfMonth = new Date(Date.UTC(priorYear, month, 0)).getUTCDate();
  return `${priorYear}-${String(month).padStart(2, "0")}-${String(Math.min(day, lastDayOfMonth)).padStart(2, "0")}`;
}
