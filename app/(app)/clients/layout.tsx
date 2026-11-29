import { ClientStoreProvider } from "./client-store";
import { getClients, getAttorneys } from "@/lib/data/records";
import { requireActiveUser } from "@/lib/auth/session";
import type { SexOption } from "@/lib/validation/client";

export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  const [rows, attorneys, { profile }] = await Promise.all([getClients(), getAttorneys(), requireActiveUser()]);
  const clients = rows.map((row) => {
    const attorney = Array.isArray(row.attorneys) ? row.attorneys[0] : row.attorneys;
    const respondent = Array.isArray(row.respondents) ? row.respondents[0] : row.respondents;
    return {
      id: row.id,
      attorneyId: row.attorney_id,
      status: row.status === "active" ? "Active" as const : "Inactive" as const,
      petitionerName: row.full_name,
      petitionerBirthdate: row.birthdate,
      petitionerSex: row.sex as SexOption | null,
      petitionerBirthplace: row.birthplace as string | null,
      petitionerContact: row.contact_no,
      petitionerEmail: row.email,
      petitionerFacebook: row.facebook_account as string | null,
      petitionerAddress: row.address,
      attorneyName: attorney?.full_name ?? "",
      attorneyContact: attorney?.contact_no ?? "",
      attorneyEmail: attorney?.email ?? "",
      respondentName: respondent?.full_name ?? "",
      respondentBirthdate: respondent?.birthdate ?? "",
      respondentSex: (respondent?.sex ?? null) as SexOption | null,
      respondentBirthplace: (respondent?.birthplace ?? null) as string | null,
      respondentContact: respondent?.contact_no ?? "",
      respondentEmail: respondent?.email ?? "",
      respondentFacebook: (respondent?.facebook_account ?? null) as string | null,
      respondentAddress: respondent?.address ?? "",
    };
  });
  return <ClientStoreProvider key={JSON.stringify(clients)} initialClients={clients} attorneys={attorneys} role={profile.role}>{children}</ClientStoreProvider>;
}
