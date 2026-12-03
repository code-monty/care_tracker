import { describe, expect, it } from "vitest";
import {
  buildCalendarDays,
  buildYearRange,
  formatIsoDate,
  isIsoDateInRange,
  isMonthInRange,
  isYearInRange,
  parseIsoDate,
  shiftMonth,
  yearRangeStartFor,
} from "./date-calendar";

describe("date-calendar helpers", () => {
  it("parses valid ISO dates and rejects invalid calendar dates", () => {
    expect(parseIsoDate("1990-05-15")).toEqual({ year: 1990, month: 5, day: 15 });
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseIsoDate("2025-02-29")).toBeNull();
    expect(parseIsoDate("2025-04-31")).toBeNull();
    expect(parseIsoDate("2025-13-01")).toBeNull();
    expect(parseIsoDate("1990/05/15")).toBeNull();
  });

  it("formats ISO dates with zero-padded year, month, and day", () => {
    expect(formatIsoDate(1995, 3, 7)).toBe("1995-03-07");
  });

  it("shifts months across year boundaries", () => {
    expect(shiftMonth(2025, 1, -1)).toEqual({ year: 2024, month: 12 });
    expect(shiftMonth(2025, 12, 1)).toEqual({ year: 2026, month: 1 });
  });

  it("builds 12-year ranges cleanly", () => {
    const start = yearRangeStartFor(2025);
    expect(start).toBe(2020);
    expect(buildYearRange(start)).toEqual([
      2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031,
    ]);
    expect(yearRangeStartFor(1990)).toBe(1984);
  });

  it("builds 42 day cells aligned to Sunday–Saturday with range bounds", () => {
    // November 2025 starts on Saturday (index 6) and has 30 days
    const cells = buildCalendarDays(2025, 11, "2025-11-05", "2025-11-20");
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({
      iso: "2025-10-26",
      day: 26,
      inCurrentMonth: false,
      disabled: true,
    });
    expect(cells[6]).toEqual({
      iso: "2025-11-01",
      day: 1,
      inCurrentMonth: true,
      disabled: true,
    });
    expect(cells[10]).toEqual({
      iso: "2025-11-05",
      day: 5,
      inCurrentMonth: true,
      disabled: false,
    });
    expect(cells[25]).toEqual({
      iso: "2025-11-20",
      day: 20,
      inCurrentMonth: true,
      disabled: false,
    });
    expect(cells[26]).toEqual({
      iso: "2025-11-21",
      day: 21,
      inCurrentMonth: true,
      disabled: true,
    });
  });

  it("checks date, month, and year bounds accurately", () => {
    expect(isIsoDateInRange("2025-12-03", "1900-01-01", "2025-12-03")).toBe(true);
    expect(isIsoDateInRange("2025-12-04", "1900-01-01", "2025-12-03")).toBe(false);
    expect(isMonthInRange(2025, 12, "1900-01-01", "2025-12-03")).toBe(true);
    expect(isMonthInRange(2026, 1, "1900-01-01", "2025-12-03")).toBe(false);
    expect(isYearInRange(2025, "1900-01-01", "2025-12-03")).toBe(true);
    expect(isYearInRange(2026, "1900-01-01", "2025-12-03")).toBe(false);
  });
});
