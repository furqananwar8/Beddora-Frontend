"use client";

import * as React from "react";
import { CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Dates are plain "YYYY-MM-DD" strings end to end. All arithmetic goes
 * through UTC so the browser's local zone can never shift a day.
 * `to` is optional: `{ from }` alone is a single-day selection.
 */
export interface DateRangeValue {
  from?: string;
  to?: string;
}

interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  /** Zone used to decide what "today" is for presets/highlighting. */
  timeZone?: string;
  placeholder?: string;
  className?: string;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function toUtcDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number) {
  const d = toUtcDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

function formatLabel(iso: string, withYear = true) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(toUtcDate(iso));
}

export function formatDateRange({ from, to }: DateRangeValue) {
  if (!from) return "";
  if (!to || to === from) return formatLabel(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${formatLabel(from, !sameYear)} – ${formatLabel(to)}`;
}

/** Monday-first grid of ISO dates (null = padding) for a UTC year/month. */
function buildMonth(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(toIso(new Date(Date.UTC(year, month, day))));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function DateRangePicker({
  value,
  onChange,
  timeZone = "America/Los_Angeles",
  placeholder = "Any date",
  className,
}: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [hovered, setHovered] = React.useState<string | null>(null);

  const today = React.useMemo(() => formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd"), [timeZone]);
  // e.g. "PDT" in summer, "PST" in winter: the grid days are days in this zone.
  const zoneAbbr = React.useMemo(() => formatInTimeZone(new Date(), timeZone, "zzz"), [timeZone]);

  const initialMonth = () => {
    const anchor = toUtcDate(value.from ?? today);
    return { year: anchor.getUTCFullYear(), month: anchor.getUTCMonth() };
  };
  const [view, setView] = React.useState(initialMonth);

  const handleOpenChange = (next: boolean) => {
    if (next) setView(initialMonth()); // jump to the selection each time it opens
    setHovered(null);
    setOpen(next);
  };

  const shiftMonth = (delta: number) =>
    setView(({ year, month }) => {
      const d = new Date(Date.UTC(year, month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });

  const { from, to } = value;
  const selectingEnd = !!from && !to;

  const handleDayClick = (iso: string) => {
    if (!from || to) {
      onChange({ from: iso }); // start a new selection (single day for now)
    } else if (iso === from) {
      onChange({ from }); // clicking the same day again keeps it a single day
    } else if (iso < from) {
      onChange({ from: iso, to: from });
    } else {
      onChange({ from, to: iso });
    }
  };

  // Range shown in the grid, including a live preview while picking the end.
  const [rangeStart, rangeEnd] = (() => {
    if (!from) return [null, null];
    const end = to ?? (selectingEnd && hovered ? hovered : from);
    return end < from ? [end, from] : [from, end];
  })();

  const presets: { label: string; range: DateRangeValue }[] = [
    { label: "Today", range: { from: today } },
    { label: "Tomorrow", range: { from: addDays(today, 1) } },
    { label: "Next 7 days", range: { from: today, to: addDays(today, 6) } },
    { label: "Next 30 days", range: { from: today, to: addDays(today, 29) } },
    { label: "Last 7 days", range: { from: addDays(today, -6), to: today } },
  ];

  const isPresetActive = (range: DateRangeValue) =>
    range.from === from && (range.to ?? range.from) === (to ?? from);

  const cells = buildMonth(view.year, view.month);
  const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(view.year, view.month, 1))
  );
  const label = formatDateRange(value);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <div className={cn("relative", className)}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn("w-full justify-start gap-2 pr-8 font-normal", !label && "text-muted-foreground")}
          >
            <CalendarIcon className="h-4 w-4 text-zinc-400" />
            <span className="truncate">{label || placeholder}</span>
          </Button>
        </PopoverTrigger>
        {label && (
          <button
            type="button"
            onClick={() => onChange({})}
            aria-label="Clear dates"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <PopoverContent align="start" className="w-auto p-0">
        <div className="flex flex-col sm:flex-row">
          {/* Presets */}
          <div className="flex gap-1 overflow-x-auto border-b border-zinc-200 p-2 sm:w-36 sm:flex-col sm:border-b-0 sm:border-r dark:border-zinc-800">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  onChange(p.range);
                  setOpen(false);
                }}
                className={cn(
                  "whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-sm font-medium transition-colors",
                  isPresetActive(p.range)
                    ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Month grid */}
          <div className="p-3">
            <div className="mb-2 flex items-center justify-between">
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{monthLabel}</div>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(1)} aria-label="Next month">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <p className="mb-2 text-center text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Dates are in {zoneAbbr}, not your local time
            </p>

            <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-zinc-400">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7" onMouseLeave={() => setHovered(null)}>
              {cells.map((iso, i) => {
                if (!iso) return <div key={`pad-${i}`} className="h-9 w-9" />;

                const isStart = iso === rangeStart;
                const isEnd = iso === rangeEnd;
                const isEdge = isStart || isEnd;
                const inRange = !!rangeStart && !!rangeEnd && iso > rangeStart && iso < rangeEnd;
                const isToday = iso === today;

                return (
                  <div
                    key={iso}
                    className={cn(
                      "flex h-9 items-center justify-center",
                      inRange && "bg-indigo-50 dark:bg-indigo-900/20",
                      isStart && rangeStart !== rangeEnd && "rounded-l-md bg-indigo-50 dark:bg-indigo-900/20",
                      isEnd && rangeStart !== rangeEnd && "rounded-r-md bg-indigo-50 dark:bg-indigo-900/20"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleDayClick(iso)}
                      onMouseEnter={() => setHovered(iso)}
                      aria-pressed={isEdge}
                      aria-label={formatLabel(iso)}
                      className={cn(
                        "h-9 w-9 rounded-md text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50",
                        isEdge
                          ? "bg-indigo-600 font-semibold text-white"
                          : inRange
                            ? "text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/40"
                            : "text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800",
                        !isEdge && isToday && "font-semibold ring-1 ring-inset ring-indigo-500/40"
                      )}
                    >
                      {Number(iso.slice(8))}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">
                {!from ? "Pick a day, or two days for a range" : selectingEnd ? "Pick an end date, or Done for a single day" : label}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange({})} disabled={!from}>
                  Clear
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setOpen(false)}
                  className="bg-indigo-600 text-white hover:bg-indigo-600/90"
                >
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
