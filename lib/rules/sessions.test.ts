import { describe, expect, it } from "vitest";
import {
  PRESET_SESSION_LABELS,
  canManageClientSessions,
  isPresetSessionLabel,
  suggestNextSessionLabel,
} from "./sessions";
import { addClientSessionSchema, updateClientSessionSchema } from "../validation/sessions";

describe("client session rules", () => {
  it("allows only admin and secretary to manage client sessions", () => {
    expect(canManageClientSessions("admin")).toBe(true);
    expect(canManageClientSessions("secretary")).toBe(true);
    expect(canManageClientSessions("staff")).toBe(false);
    expect(canManageClientSessions("")).toBe(false);
  });

  it("identifies preset session labels", () => {
    expect(isPresetSessionLabel("1st Session")).toBe(true);
    expect(isPresetSessionLabel("10th Session")).toBe(true);
    expect(isPresetSessionLabel("Intake Session")).toBe(false);
  });

  it("suggests the next unused ordinal session label", () => {
    expect(suggestNextSessionLabel([])).toBe("1st Session");
    expect(suggestNextSessionLabel(["1st Session", "2nd session"])).toBe("3rd Session");
    expect(suggestNextSessionLabel(["Intake", "1st Session"])).toBe("2nd Session");
    expect(suggestNextSessionLabel(PRESET_SESSION_LABELS)).toBe("Other");
  });

  it("validates add and update session inputs with Zod", () => {
    const clientId = "c3000000-0000-4000-8000-000000000001";
    const sessionId = "c4000000-0000-4000-8000-000000000001";

    expect(
      addClientSessionSchema.parse({
        clientId,
        sessionLabel: "  1st Session  ",
        sessionDate: "2025-03-24",
      }),
    ).toEqual({
      clientId,
      sessionLabel: "1st Session",
      sessionDate: "2025-03-24",
    });

    expect(() =>
      addClientSessionSchema.parse({
        clientId,
        sessionLabel: "   ",
        sessionDate: "2025-03-24",
      }),
    ).toThrow();

    expect(() =>
      updateClientSessionSchema.parse({
        clientId,
        sessionId,
        sessionLabel: "2nd Session",
        sessionDate: "invalid-date",
      }),
    ).toThrow();
  });
});
