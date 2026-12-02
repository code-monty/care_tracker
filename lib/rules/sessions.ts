export const PRESET_SESSION_LABELS = [
  "1st Session",
  "2nd Session",
  "3rd Session",
  "4th Session",
  "5th Session",
  "6th Session",
  "7th Session",
  "8th Session",
  "9th Session",
  "10th Session",
] as const;

export function canManageClientSessions(role: string): boolean {
  return role === "admin" || role === "secretary";
}

export function isPresetSessionLabel(label: string): boolean {
  return (PRESET_SESSION_LABELS as readonly string[]).includes(label);
}

export function suggestNextSessionLabel(existingLabels: readonly string[]): string {
  const used = new Set(existingLabels.map((label) => label.trim().toLowerCase()));
  const next = PRESET_SESSION_LABELS.find((preset) => !used.has(preset.toLowerCase()));
  return next ?? "Other";
}
