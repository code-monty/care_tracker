export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface ParsedIsoDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface CalendarDayCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  disabled: boolean;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(value: string): ParsedIsoDate | null {
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayInManilaIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function yearRangeStartFor(year: number, baseYear = 1900): number {
  return baseYear + Math.floor((year - baseYear) / 12) * 12;
}

export function buildYearRange(startYear: number): number[] {
  return Array.from({ length: 12 }, (_, index) => startYear + index);
}

export function isIsoDateInRange(iso: string, minDate?: string, maxDate?: string): boolean {
  if (minDate && iso < minDate) return false;
  if (maxDate && iso > maxDate) return false;
  return true;
}

export function isMonthInRange(year: number, month: number, minDate?: string, maxDate?: string): boolean {
  const firstDay = formatIsoDate(year, month, 1);
  const lastDay = formatIsoDate(year, month, daysInMonth(year, month));
  if (minDate && lastDay < minDate) return false;
  if (maxDate && firstDay > maxDate) return false;
  return true;
}

export function isYearInRange(year: number, minDate?: string, maxDate?: string): boolean {
  const firstDay = formatIsoDate(year, 1, 1);
  const lastDay = formatIsoDate(year, 12, 31);
  if (minDate && lastDay < minDate) return false;
  if (maxDate && firstDay > maxDate) return false;
  return true;
}

export function buildCalendarDays(
  viewYear: number,
  viewMonth: number,
  minDate?: string,
  maxDate?: string,
): CalendarDayCell[] {
  const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
  const totalDays = daysInMonth(viewYear, viewMonth);
  const prev = shiftMonth(viewYear, viewMonth, -1);
  const prevTotalDays = daysInMonth(prev.year, prev.month);
  const next = shiftMonth(viewYear, viewMonth, 1);

  const cells: CalendarDayCell[] = [];

  for (let offset = firstWeekday - 1; offset >= 0; offset--) {
    const day = prevTotalDays - offset;
    const iso = formatIsoDate(prev.year, prev.month, day);
    cells.push({
      iso,
      day,
      inCurrentMonth: false,
      disabled: !isIsoDateInRange(iso, minDate, maxDate),
    });
  }

  for (let day = 1; day <= totalDays; day++) {
    const iso = formatIsoDate(viewYear, viewMonth, day);
    cells.push({
      iso,
      day,
      inCurrentMonth: true,
      disabled: !isIsoDateInRange(iso, minDate, maxDate),
    });
  }

  let trailingDay = 1;
  while (cells.length < 42) {
    const iso = formatIsoDate(next.year, next.month, trailingDay);
    cells.push({
      iso,
      day: trailingDay,
      inCurrentMonth: false,
      disabled: !isIsoDateInRange(iso, minDate, maxDate),
    });
    trailingDay += 1;
  }

  return cells;
}
