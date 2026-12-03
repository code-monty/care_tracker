"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  MONTH_NAMES,
  WEEKDAY_LABELS,
  buildCalendarDays,
  buildYearRange,
  isMonthInRange,
  isYearInRange,
  parseIsoDate,
  shiftMonth,
  todayInManilaIso,
  yearRangeStartFor,
} from "@/lib/rules/date-calendar";
import styles from "./date-calendar.module.css";

type CalendarView = "days" | "months" | "years";

interface PopoverCoords {
  top: number;
  left: number;
  placement: "bottom" | "top";
}

export interface DateCalendarProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onBlur?: (currentValue: string) => void;
  minDate?: string;
  maxDate?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  variant?: "default" | "compact";
  calendarLabel?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

const DEFAULT_MIN_DATE = "1900-01-01";
const DEFAULT_MAX_DATE = "2100-12-31";
const POPOVER_WIDTH = 296;
const POPOVER_ESTIMATED_HEIGHT = 336;
const VIEWPORT_MARGIN = 8;

function resolveInitialAnchor(value: string, todayIso: string, minDate: string, maxDate: string) {
  const parsedValue = parseIsoDate(value);
  if (parsedValue) return parsedValue;

  const clampedIso = todayIso > maxDate ? maxDate : todayIso < minDate ? minDate : todayIso;
  return parseIsoDate(clampedIso) ?? { year: 2000, month: 1, day: 1 };
}

export default function DateCalendar({
  id,
  value,
  onChange,
  onBlur,
  minDate = DEFAULT_MIN_DATE,
  maxDate = DEFAULT_MAX_DATE,
  placeholder = "YYYY-MM-DD",
  required,
  disabled,
  autoFocus,
  variant = "default",
  calendarLabel,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: DateCalendarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => todayInManilaIso(), []);
  const todayParsed = useMemo(() => parseIsoDate(todayIso), [todayIso]);
  const selectedParsed = useMemo(() => parseIsoDate(value), [value]);

  const initialAnchor = resolveInitialAnchor(value, todayIso, minDate, maxDate);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<CalendarView>("days");
  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);
  const [yearRangeStart, setYearRangeStart] = useState(() => yearRangeStartFor(initialAnchor.year));
  const [coords, setCoords] = useState<PopoverCoords>({ top: 0, left: 0, placement: "bottom" });

  const minParsed = useMemo(() => parseIsoDate(minDate), [minDate]);
  const maxParsed = useMemo(() => parseIsoDate(maxDate), [maxDate]);
  const minYear = minParsed?.year ?? 1900;
  const maxYear = maxParsed?.year ?? 2100;

  const updatePosition = useCallback(() => {
    const anchor = rootRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const availableWidth = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - availableWidth - VIEWPORT_MARGIN),
    );

    const popoverHeight = popoverRef.current?.offsetHeight || POPOVER_ESTIMATED_HEIGHT;
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openAbove = spaceBelow < popoverHeight && spaceAbove >= popoverHeight;

    setCoords({
      top: openAbove ? rect.top - 6 : rect.bottom + 6,
      left,
      placement: openAbove ? "top" : "bottom",
    });
  }, []);

  const syncAnchorToValue = useCallback(
    (candidate: string) => {
      const anchor = resolveInitialAnchor(candidate, todayIso, minDate, maxDate);
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
      setYearRangeStart(yearRangeStartFor(anchor.year));
    },
    [maxDate, minDate, todayIso],
  );

  const openPopover = useCallback(() => {
    if (disabled) return;
    syncAnchorToValue(value);
    setView("days");
    setOpen(true);
  }, [disabled, syncAnchorToValue, value]);

  const closePopover = useCallback(() => {
    setOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const popoverEl = popoverRef.current;
    if (popoverEl && "showPopover" in popoverEl && typeof popoverEl.showPopover === "function") {
      try {
        if (!popoverEl.matches(":popover-open")) popoverEl.showPopover();
      } catch {
        // Fallback to standard fixed positioning if top-layer promotion is unavailable.
      }
    }
    updatePosition();
    return () => {
      if (popoverEl && "hidePopover" in popoverEl && typeof popoverEl.hidePopover === "function") {
        try {
          if (popoverEl.matches(":popover-open")) popoverEl.hidePopover();
        } catch {
          // Ignore if already hidden.
        }
      }
    };
  }, [open, view, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
      onBlur?.(inputRef.current?.value ?? value);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleReposition() {
      updatePosition();
    }

    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, onBlur, updatePosition, value]);

  const dayCells = useMemo(
    () => buildCalendarDays(viewYear, viewMonth, minDate, maxDate),
    [viewYear, viewMonth, minDate, maxDate],
  );
  const yearCells = useMemo(() => buildYearRange(yearRangeStart), [yearRangeStart]);

  const prevMonthTarget = shiftMonth(viewYear, viewMonth, -1);
  const nextMonthTarget = shiftMonth(viewYear, viewMonth, 1);

  const canGoPrev =
    view === "days"
      ? isMonthInRange(prevMonthTarget.year, prevMonthTarget.month, minDate, maxDate)
      : view === "months"
        ? isYearInRange(viewYear - 1, minDate, maxDate)
        : yearRangeStart - 1 >= minYear;

  const canGoNext =
    view === "days"
      ? isMonthInRange(nextMonthTarget.year, nextMonthTarget.month, minDate, maxDate)
      : view === "months"
        ? isYearInRange(viewYear + 1, minDate, maxDate)
        : yearRangeStart + 12 <= maxYear;

  function handlePrev() {
    if (!canGoPrev) return;
    if (view === "days") {
      setViewYear(prevMonthTarget.year);
      setViewMonth(prevMonthTarget.month);
    } else if (view === "months") {
      setViewYear((current) => current - 1);
    } else {
      setYearRangeStart((current) => current - 12);
    }
  }

  function handleNext() {
    if (!canGoNext) return;
    if (view === "days") {
      setViewYear(nextMonthTarget.year);
      setViewMonth(nextMonthTarget.month);
    } else if (view === "months") {
      setViewYear((current) => current + 1);
    } else {
      setYearRangeStart((current) => current + 12);
    }
  }

  function handleSelectDay(iso: string) {
    onChange(iso);
    closePopover();
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function handleSelectMonth(monthNumber: number) {
    setViewMonth(monthNumber);
    setView("days");
  }

  function handleSelectYear(yearNumber: number) {
    setViewYear(yearNumber);
    setView("months");
  }

  function handleInputChange(nextRaw: string) {
    onChange(nextRaw);
    const parsed = parseIsoDate(nextRaw);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
      setYearRangeStart(yearRangeStartFor(parsed.year));
    }
  }

  function handleFieldBlur(event: React.FocusEvent<HTMLInputElement>) {
    const related = event.relatedTarget as Node | null;
    if (related && (rootRef.current?.contains(related) || popoverRef.current?.contains(related))) {
      return;
    }
    if (open) setOpen(false);
    onBlur?.(event.target.value);
  }

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${variant === "compact" ? styles.compact : ""}`}
    >
      <div
        className={styles.inputRow}
        data-invalid={ariaInvalid ? "true" : undefined}
        data-disabled={disabled ? "true" : undefined}
      >
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={styles.input}
          value={value}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          onClick={() => {
            if (!open && !disabled) openPopover();
          }}
          onChange={(event) => handleInputChange(event.target.value)}
          onBlur={handleFieldBlur}
        />
        <button
          ref={triggerRef}
          type="button"
          className={styles.calendarButton}
          disabled={disabled}
          aria-label={calendarLabel ? `Open ${calendarLabel} calendar` : "Open calendar"}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => (open ? closePopover() : openPopover())}
        >
          <Calendar size={variant === "compact" ? 15 : 16} aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div
          ref={popoverRef}
          popover="manual"
          role="dialog"
          aria-label={
            calendarLabel ?? ariaLabel
              ? `${calendarLabel ?? ariaLabel} calendar`
              : "Choose date"
          }
          className={styles.popover}
          data-placement={coords.placement}
          style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
        >
          <span className={styles.handleBar} aria-hidden="true" />

          <div className={styles.header}>
            <button
              type="button"
              className={styles.navButton}
              disabled={!canGoPrev}
              aria-label={
                view === "days"
                  ? "Previous month"
                  : view === "months"
                    ? "Previous year"
                    : "Previous 12 years"
              }
              onClick={handlePrev}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>

            <div className={styles.headerTitle}>
              {view === "days" && (
                <>
                  <button
                    type="button"
                    className={styles.headerSwitch}
                    aria-label="Choose month"
                    onClick={() => setView("months")}
                  >
                    {MONTH_NAMES[viewMonth - 1]}
                  </button>
                  <button
                    type="button"
                    className={styles.headerSwitch}
                    aria-label="Choose year"
                    onClick={() => {
                      setYearRangeStart(yearRangeStartFor(viewYear));
                      setView("years");
                    }}
                  >
                    {viewYear}
                  </button>
                </>
              )}

              {view === "months" && (
                <button
                  type="button"
                  className={styles.headerSwitch}
                  aria-label="Choose year"
                  onClick={() => {
                    setYearRangeStart(yearRangeStartFor(viewYear));
                    setView("years");
                  }}
                >
                  {viewYear}
                </button>
              )}

              {view === "years" && (
                <span className={styles.headerRange}>
                  {yearRangeStart} - {yearRangeStart + 11}
                </span>
              )}
            </div>

            <button
              type="button"
              className={styles.navButton}
              disabled={!canGoNext}
              aria-label={
                view === "days"
                  ? "Next month"
                  : view === "months"
                    ? "Next year"
                    : "Next 12 years"
              }
              onClick={handleNext}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.body}>
            {view === "days" && (
              <>
                <div className={styles.weekdays} aria-hidden="true">
                  {WEEKDAY_LABELS.map((day) => (
                    <span key={day} className={styles.weekday}>
                      {day}
                    </span>
                  ))}
                </div>
                <div className={styles.daysGrid}>
                  {dayCells.map((cell) => {
                    const isSelected = cell.iso === value;
                    const isToday = cell.iso === todayIso;
                    const parsedCell = parseIsoDate(cell.iso);
                    const cellLabel = parsedCell
                      ? `${MONTH_NAMES[parsedCell.month - 1]} ${parsedCell.day}, ${parsedCell.year}`
                      : cell.iso;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        className={styles.dayButton}
                        disabled={cell.disabled}
                        aria-label={cellLabel}
                        aria-pressed={isSelected}
                        data-selected={isSelected ? "true" : undefined}
                        data-today={isToday ? "true" : undefined}
                        data-outside={!cell.inCurrentMonth ? "true" : undefined}
                        onClick={() => handleSelectDay(cell.iso)}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {view === "months" && (
              <div className={styles.tileGrid}>
                {MONTH_NAMES.map((monthName, index) => {
                  const monthNumber = index + 1;
                  const isSelected =
                    selectedParsed?.year === viewYear && selectedParsed?.month === monthNumber;
                  const isCurrent =
                    todayParsed?.year === viewYear && todayParsed?.month === monthNumber;
                  const monthDisabled = !isMonthInRange(viewYear, monthNumber, minDate, maxDate);

                  return (
                    <button
                      key={monthName}
                      type="button"
                      className={styles.gridTile}
                      disabled={monthDisabled}
                      aria-pressed={isSelected}
                      data-selected={isSelected ? "true" : undefined}
                      data-current={isCurrent ? "true" : undefined}
                      onClick={() => handleSelectMonth(monthNumber)}
                    >
                      {monthName}
                    </button>
                  );
                })}
              </div>
            )}

            {view === "years" && (
              <div className={styles.tileGrid}>
                {yearCells.map((yearNumber) => {
                  const isSelected = selectedParsed?.year === yearNumber;
                  const isCurrent = todayParsed?.year === yearNumber;
                  const yearDisabled = !isYearInRange(yearNumber, minDate, maxDate);

                  return (
                    <button
                      key={yearNumber}
                      type="button"
                      className={styles.gridTile}
                      disabled={yearDisabled}
                      aria-pressed={isSelected}
                      data-selected={isSelected ? "true" : undefined}
                      data-current={isCurrent ? "true" : undefined}
                      onClick={() => handleSelectYear(yearNumber)}
                    >
                      {yearNumber}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
