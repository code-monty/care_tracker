import { z } from "zod";

export const clientIdSchema = z.uuid();
export const sessionIdSchema = z.uuid();

export const sessionLabelSchema = z
  .string()
  .trim()
  .min(1, "Enter a session label.")
  .max(80, "Keep session labels under 80 characters.");

export const sessionDateSchema = z.iso.date("Select a valid date.");

export const addClientSessionSchema = z.object({
  clientId: clientIdSchema,
  sessionLabel: sessionLabelSchema,
  sessionDate: sessionDateSchema,
});

export const updateClientSessionSchema = z.object({
  clientId: clientIdSchema,
  sessionId: sessionIdSchema,
  sessionLabel: sessionLabelSchema,
  sessionDate: sessionDateSchema,
});

export const deleteClientSessionSchema = z.object({
  clientId: clientIdSchema,
  sessionId: sessionIdSchema,
});
