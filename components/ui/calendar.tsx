"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Schedules are Pacific-time calendar days; "today" is decided in this zone. */
const DEFAULT_TIME_ZONE = "America/Los_Angeles";

// Grid cells are local-midnight Dates standing for plain calendar days, so
// format from local parts. toISOString() converted to UTC and shifted every
// day back by one for users ahead of UTC (clicking 15 gave "…-14").
function formatIsoDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMonthLabel(date: Date) {
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(date);
}

function buildMonthGrid(currentMonth: Date) {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const startDay = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const grid: Array<Date | null> = [];
  const firstDateIndex = (startDay + 6) % 7;

  for (let i = 0; i < firstDateIndex; i += 1) {
    grid.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    grid.push(new Date(year, month, day));
  }

  while (grid.length % 7 !== 0) {
    grid.push(null);
  }

  return grid;
}

interface CalendarProps {
  // Original API
  value?: string;
  min?: string;
  onChange?: (value: string) => void;
  className?: string;

  // shadcn / react-day-picker compatible API
  mode?: "single" | "range";
  required?: boolean;
  selected?: Date | undefined;
  onSelect?: (date: Date | undefined) => void;
  disabled?: (date: Date) => boolean;

  /** Zone that decides "today" (highlight + default month). Default: Pacific. */
  timeZone?: string;
}

export function Calendar({
  value,
  min,
  onChange,
  className,
  mode,
  required,
  selected,
  onSelect,
  disabled,
  timeZone = DEFAULT_TIME_ZONE,
}: CalendarProps) {
  const todayIso = formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd");
  const zoneAbbr = formatInTimeZone(new Date(), timeZone, "zzz"); // PDT / PST
  // Normalize props: support both APIs
  const normalizedValue = selected ? formatIsoDate(selected) : value;
  const normalizedOnChange = (iso: string) => {
    if (onChange) onChange(iso);
    if (onSelect) {
      const d = new Date(iso + "T00:00:00");
      onSelect(Number.isNaN(d.getTime()) ? undefined : d);
    }
  };

  const [currentMonth, setCurrentMonth] = React.useState(() => {
    if (normalizedValue) {
      const parsed = new Date(normalizedValue + "T00:00:00");
      if (!Number.isNaN(parsed.getTime())) {
        return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
      }
    }
    // Open on the current PT month.
    const [y, m] = todayIso.split("-").map(Number);
    return new Date(y, m - 1, 1);
  });

  React.useEffect(() => {
    if (!normalizedValue) return;
    const selectedDate = new Date(normalizedValue + "T00:00:00");
    if (!Number.isNaN(selectedDate.getTime())) {
      setCurrentMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    }
  }, [normalizedValue]);

  const minDate = min ? new Date(min + "T00:00:00") : null;
  const grid = React.useMemo(() => buildMonthGrid(currentMonth), [currentMonth]);

  const handleSelect = (date: Date) => {
    const iso = formatIsoDate(date);
    if (minDate && date < minDate) return;
    if (disabled && disabled(date)) return;
    normalizedOnChange(iso);
  };

  const isSelectable = (date: Date) => {
    if (minDate && date < minDate) return false;
    if (disabled && disabled(date)) return false;
    return true;
  };

  return (
    <div className={cn("space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950", className)}>
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {getMonthLabel(currentMonth)}
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-center text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
        Dates are in {zoneAbbr}, not your local time
      </p>
      <div className="grid grid-cols-7 gap-2 text-[10px] uppercase tracking-[0.2em] text-zinc-400 dark:text-zinc-500">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
          <div key={label} className="text-center font-semibold">
            {label}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-2">
        {grid.map((date, index) => {
          if (!date) {
            return <div key={index} className="h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900" />;
          }

          const dateIso = formatIsoDate(date);
          const isSelected = dateIso === normalizedValue;
          const isToday = todayIso === dateIso; // today in PT, not the viewer's zone
          const selectable = isSelectable(date);

          return (
            <button
              key={dateIso}
              type="button"
              onClick={() => handleSelect(date)}
              disabled={!selectable}
              className={cn(
                "h-10 rounded-lg text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50",
                !selectable && "cursor-not-allowed bg-zinc-100 text-zinc-400 dark:bg-zinc-900 dark:text-zinc-600",
                selectable && "bg-zinc-50 text-zinc-900 hover:bg-indigo-50 hover:text-indigo-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800",
                isSelected && "bg-indigo-600 text-white shadow-sm",
                !isSelected && isToday && "ring-1 ring-indigo-500/40"
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}