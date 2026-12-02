"use server";

import { revalidatePath } from "next/cache";
import { requireActiveUser } from "@/lib/auth/session";
import { canManageClientSessions } from "@/lib/rules/sessions";
import { createClient } from "@/lib/supabase/server";
import {
  addClientSessionSchema,
  clientIdSchema,
  deleteClientSessionSchema,
  updateClientSessionSchema,
} from "@/lib/validation/sessions";

export type ClientSession = {
  id: string;
  sessionLabel: string;
  sessionDate: string;
};

export type ClientSessionsPayload = {
  sessions: ClientSession[];
  role: string;
};

type DbClient = Awaited<ReturnType<typeof createClient>>;

async function assertActiveClient(db: DbClient, clientId: string) {
  const { data: client, error } = await db
    .from("clients")
    .select("id")
    .eq("id", clientId)
    .eq("is_archived", false)
    .maybeSingle();
  if (error || !client) throw new Error("Client unavailable.");
}

async function fetchSessionsPayload(
  db: DbClient,
  clientId: string,
  role: string,
): Promise<ClientSessionsPayload> {
  await assertActiveClient(db, clientId);
  const { data, error } = await db
    .from("client_sessions")
    .select("id,session_label,session_date")
    .eq("client_id", clientId)
    .order("session_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error("Unable to load session dates.");

  return {
    sessions: (data ?? []).map((row) => ({
      id: row.id,
      sessionLabel: row.session_label,
      sessionDate: row.session_date,
    })),
    role,
  };
}

export async function getClientSessions(clientId: string): Promise<ClientSessionsPayload> {
  const { profile } = await requireActiveUser();
  const parsedClientId = clientIdSchema.parse(clientId);
  const db = await createClient();
  return fetchSessionsPayload(db, parsedClientId, profile.role);
}

export async function addClientSession(input: {
  clientId: string;
  sessionLabel: string;
  sessionDate: string;
}): Promise<ClientSessionsPayload> {
  const { user, profile } = await requireActiveUser();
  if (!canManageClientSessions(profile.role)) throw new Error("Access denied.");
  const parsed = addClientSessionSchema.parse(input);
  const db = await createClient();
  await assertActiveClient(db, parsed.clientId);

  const { error } = await db.from("client_sessions").insert({
    client_id: parsed.clientId,
    session_label: parsed.sessionLabel,
    session_date: parsed.sessionDate,
    created_by: user.id,
  });
  if (error) throw new Error("Unable to save session date.");

  revalidatePath(`/clients/${parsed.clientId}`);
  return fetchSessionsPayload(db, parsed.clientId, profile.role);
}

export async function updateClientSession(input: {
  clientId: string;
  sessionId: string;
  sessionLabel: string;
  sessionDate: string;
}): Promise<ClientSessionsPayload> {
  const { profile } = await requireActiveUser();
  if (!canManageClientSessions(profile.role)) throw new Error("Access denied.");
  const parsed = updateClientSessionSchema.parse(input);
  const db = await createClient();
  await assertActiveClient(db, parsed.clientId);

  const { error } = await db
    .from("client_sessions")
    .update({
      session_label: parsed.sessionLabel,
      session_date: parsed.sessionDate,
    })
    .eq("id", parsed.sessionId)
    .eq("client_id", parsed.clientId);
  if (error) throw new Error("Unable to update session date.");

  revalidatePath(`/clients/${parsed.clientId}`);
  return fetchSessionsPayload(db, parsed.clientId, profile.role);
}

export async function deleteClientSession(input: {
  clientId: string;
  sessionId: string;
}): Promise<ClientSessionsPayload> {
  const { profile } = await requireActiveUser();
  if (!canManageClientSessions(profile.role)) throw new Error("Access denied.");
  const parsed = deleteClientSessionSchema.parse(input);
  const db = await createClient();
  await assertActiveClient(db, parsed.clientId);

  const { error } = await db
    .from("client_sessions")
    .delete()
    .eq("id", parsed.sessionId)
    .eq("client_id", parsed.clientId);
  if (error) throw new Error("Unable to delete session date.");

  revalidatePath(`/clients/${parsed.clientId}`);
  return fetchSessionsPayload(db, parsed.clientId, profile.role);
}
