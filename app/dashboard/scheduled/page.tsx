"use client";

import { useState, useEffect, useCallback, useMemo, type FormEvent } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  Loader2,
  Trash2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  X,
  CalendarClock,
  SlidersHorizontal,
  MoreVertical,
  CalendarX2,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { formatInTimeZone } from "date-fns-tz";
import { useQueryClient } from "@tanstack/react-query";

import { useScheduledJobs, ScheduledJob } from "@/hooks/use-scheduled-jobs";
import { useDashboard } from "@/lib/context/dashboard-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DateRangePicker, formatDateRange, type DateRangeValue } from "@/components/ui/date-range-picker";

const TARGET_TZ = "America/Los_Angeles";
const PAGE_SIZES = [20, 50, 100];
const DEFAULT_PAGE_SIZE = 20;
const COLUMN_COUNT = 9;

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "processing", label: "Processing" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "cancelled", label: "Cancelled" },
];

const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((s) => ({ value: String(s), label: `${s} / page` }));

const statusStyles: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900/40",
  processing: "bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-400 dark:border-indigo-900/30",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-900/40",
  failed: "bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-900/40",
  cancelled: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700",
};

function readIsoDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  // Round-trip rejects impossible dates like 2026-02-31 (which Date rolls over).
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : undefined;
}

function parsePositiveInt(value: string | null, fallback: number) {
  const n = parseInt(value || "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Page numbers around the current page, e.g. 1 … 7 8 9 … 42 */
function getPageItems(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const items: (number | "ellipsis")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) items.push("ellipsis");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("ellipsis");
  items.push(total);
  return items;
}

function formatPT(value: string | null | undefined, pattern: string) {
  return value ? formatInTimeZone(new Date(value), TARGET_TZ, pattern) : "—";
}

export default function ScheduledCampaignsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { clearSelectedCampaign } = useDashboard();

  const page = parsePositiveInt(searchParams.get("page"), 1);
  const limitParam = parsePositiveInt(searchParams.get("limit"), DEFAULT_PAGE_SIZE);
  const limit = PAGE_SIZES.includes(limitParam) ? limitParam : DEFAULT_PAGE_SIZE;
  const status = searchParams.get("status") || undefined;
  const search = searchParams.get("search") || "";
  // Ignore malformed dates in a hand-edited URL instead of letting the API 400.
  const startDate = readIsoDate(searchParams.get("startDate"));
  const endDateParam = startDate ? readIsoDate(searchParams.get("endDate")) : undefined;
  const endDate = endDateParam && endDateParam > startDate! ? endDateParam : undefined;

  // Draft filter values: editing these does NOT hit the API. They are only
  // applied (pushed to the URL, which drives the query) via the Filter button.
  const [searchInput, setSearchInput] = useState(search);
  const [statusInput, setStatusInput] = useState(status ?? "all");
  const [dateInput, setDateInput] = useState<DateRangeValue>({ from: startDate, to: endDate });
  const [jumpInput, setJumpInput] = useState("");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showRangeDialog, setShowRangeDialog] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  /** Merge changes into the URL. `replace` keeps typing/filtering out of history. */
  const updateParams = useCallback(
    (changes: Record<string, string | null>, { replace = false } = {}) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "") params.delete(key);
        else params.set(key, value);
      }
      const url = `${pathname}?${params.toString()}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [searchParams, pathname, router]
  );

  // Reset the drafts when the applied filters change in the URL (back/forward).
  const appliedKey = `${search}|${status ?? "all"}|${startDate ?? ""}|${endDate ?? ""}`;
  const [syncedKey, setSyncedKey] = useState(appliedKey);
  if (syncedKey !== appliedKey) {
    setSyncedKey(appliedKey);
    setSearchInput(search);
    setStatusInput(status ?? "all");
    setDateInput({ from: startDate, to: endDate });
  }

  // A single day is `{ from }`; normalise `to === from` to the same thing.
  const draftFrom = dateInput.from;
  const draftTo = dateInput.to && dateInput.to !== dateInput.from ? dateInput.to : undefined;

  const hasPendingChanges =
    searchInput.trim() !== search ||
    statusInput !== (status ?? "all") ||
    draftFrom !== startDate ||
    draftTo !== endDate;
  const hasAppliedFilters = !!(search || status || startDate);

  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } = useScheduledJobs({
    page,
    limit,
    status,
    search,
    startDate,
    endDate,
    timezone: TARGET_TZ,
  });

  const jobs: ScheduledJob[] = data?.data ?? [];
  const meta = data?.meta;
  const total = meta?.total ?? 0;
  const totalPages = meta?.totalPages ?? 0;
  const isRefreshing = isFetching && !isLoading;

  // If the URL points past the last page (e.g. ?page=8 with a search that
  // only matches 2 pages) bounce to the last valid page instead of showing
  // an empty table with the pagination hidden.
  useEffect(() => {
    if (!meta || isPlaceholderData) return;
    const lastPage = Math.max(1, totalPages);
    if (page > lastPage) updateParams({ page: String(lastPage) }, { replace: true });
  }, [meta, isPlaceholderData, page, totalPages, updateParams]);

  const applyFilters = (e?: FormEvent) => {
    e?.preventDefault();
    if (!hasPendingChanges) {
      refetch();
      return;
    }
    const trimmed = searchInput.trim();
    setSearchInput(trimmed);
    updateParams({
      search: trimmed || null,
      status: statusInput === "all" ? null : statusInput,
      startDate: draftFrom ?? null,
      endDate: draftTo ?? null,
      page: "1",
    });
  };

  const goToPage = (target: number) => {
    const next = Math.min(Math.max(1, target), Math.max(1, totalPages));
    if (next !== page) updateParams({ page: String(next) });
  };

  const handleJump = () => {
    const n = parseInt(jumpInput, 10);
    if (Number.isFinite(n)) goToPage(n);
    setJumpInput("");
  };

  const handleDeleteAll = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/campaigns/scheduled-jobs`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) throw new Error("Failed to delete jobs");

      const result = await res.json();
      toast.success(result.message);
      clearSelectedCampaign();

      queryClient.removeQueries({ queryKey: ["campaigns"] });
      queryClient.removeQueries({ queryKey: ["campaign-schedules"] });
      queryClient.removeQueries({ queryKey: ["scheduled-jobs"] });

      await queryClient.refetchQueries({ queryKey: ["campaigns"], type: "active" });
      await refetch();
    } catch {
      toast.error("Failed to delete scheduled jobs");
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  // Hard-delete every job executing in the date range chosen in the picker
  // (PT days, any status — including jobs that haven't run yet).
  const handleDeleteRange = async () => {
    if (!draftFrom) return;
    setIsDeleting(true);
    try {
      const params = new URLSearchParams({ startDate: draftFrom, timezone: TARGET_TZ });
      if (draftTo) params.set("endDate", draftTo);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/campaigns/scheduled-jobs/range?${params}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) throw new Error("Failed to delete jobs");

      const result = await res.json();
      toast.success(result.message);
      queryClient.removeQueries({ queryKey: ["scheduled-jobs"] });
      queryClient.removeQueries({ queryKey: ["campaign-schedules"] });
      await refetch();
    } catch {
      toast.error("Failed to delete scheduled jobs in that date range");
    } finally {
      setIsDeleting(false);
      setShowRangeDialog(false);
    }
  };

  // Wipe every schedule, job and queued job (tokens/sessions untouched).
  const handleReset = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/campaigns/scheduler/reset?confirm=RESET`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) throw new Error("Reset failed");

      const result = await res.json();
      toast.success(result.message);
      clearSelectedCampaign();
      queryClient.removeQueries({ queryKey: ["campaigns"] });
      queryClient.removeQueries({ queryKey: ["campaign-schedules"] });
      queryClient.removeQueries({ queryKey: ["scheduled-jobs"] });
      await queryClient.refetchQueries({ queryKey: ["campaigns"], type: "active" });
      await refetch();
    } catch {
      toast.error("Failed to reset scheduling data");
    } finally {
      setIsDeleting(false);
      setShowResetDialog(false);
      setResetConfirmText("");
    }
  };

  const pageItems = useMemo(() => getPageItems(page, totalPages), [page, totalPages]);
  const rangeStart = total === 0 ? 0 : (Math.min(page, totalPages) - 1) * limit + 1;
  const rangeEnd = Math.min(rangeStart + jobs.length - 1, total);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Title */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Scheduled Campaigns
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400 max-w-2xl text-lg font-medium">
          Every upcoming and past enable / pause job across your campaigns.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        {/* Toolbar: search, status and dates are drafts, applied only by the Filter button */}
        <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800">
          <form onSubmit={applyFilters} className="flex w-full flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
            <div className="relative w-full md:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <Input
                type="search"
                placeholder="Search by campaign name…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setSearchInput("")}
                className="pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <Select
              items={STATUS_OPTIONS}
              value={statusInput}
              onValueChange={(value) => setStatusInput(value ? String(value) : "all")}
            >
              <SelectTrigger className="w-full cursor-pointer md:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="cursor-pointer">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <DateRangePicker
              value={dateInput}
              onChange={setDateInput}
              timeZone={TARGET_TZ}
              placeholder="Execute date (PT)"
              className="w-full md:w-60"
            />

            <Button
              type="submit"
              disabled={isFetching && !hasPendingChanges}
              className="gap-2 bg-indigo-600 font-semibold text-white hover:bg-indigo-600/90"
            >
              {isRefreshing && !isPlaceholderData ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <SlidersHorizontal className="h-4 w-4" />
              )}
              Filter
              {hasPendingChanges && <span className="h-1.5 w-1.5 rounded-full bg-white" aria-label="Unapplied changes" />}
            </Button>
          </form>

          <div className="flex items-center gap-2">
            {isPlaceholderData && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Loading" />}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon" aria-label="More actions" />}
              >
                <MoreVertical className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!draftFrom}
                  onClick={() => setShowRangeDialog(true)}
                  className="cursor-pointer"
                >
                  <CalendarX2 className="h-4 w-4" />
                  <span className="flex flex-col">
                    <span>Delete jobs in selected dates…</span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {draftFrom ? `${formatDateRange({ from: draftFrom, to: draftTo })} (PT)` : "Pick a date range first"}
                    </span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={total === 0}
                  onClick={() => setShowDeleteDialog(true)}
                  className="cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete all future scheduled jobs
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setShowResetDialog(true)}
                  className="cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span className="flex flex-col">
                    <span>Reset all scheduling data…</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Every schedule, job and queued job</span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Table: bounded height with sticky header so large pages scroll inside the card */}
        <div
          className={cn(
            "relative max-h-[calc(100vh-22rem)] min-h-[20rem] overflow-auto transition-opacity [&_[data-slot=table-container]]:overflow-visible",
            isPlaceholderData && "opacity-60"
          )}
        >
          <Table className="min-w-[1000px]">
            <TableHeader className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-950">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Campaign</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Type</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Action</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Execute date (PT)</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Execute time (PT)</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Slot</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Status</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Error</TableHead>
                <TableHead className="px-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Created (PT)</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading && !data ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <TableRow key={`sk-${i}`} className="hover:bg-transparent">
                    {Array.from({ length: COLUMN_COUNT }).map((__, j) => (
                      <TableCell key={j} className="px-4 py-3">
                        <div className="h-4 w-full max-w-[140px] animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : error ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMN_COUNT} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <AlertCircle className="h-8 w-8 text-red-500" />
                      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Failed to load scheduled jobs</p>
                      <Button variant="outline" size="sm" onClick={() => refetch()}>
                        Try again
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : jobs.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMN_COUNT} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <CalendarClock className="h-8 w-8 text-zinc-300 dark:text-zinc-600" />
                      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                        {hasAppliedFilters ? "No scheduled jobs match your filters" : "No scheduled jobs yet"}
                      </p>
                      {hasAppliedFilters && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSearchInput("");
                            setDateInput({});
                            updateParams(
                              { search: null, status: null, startDate: null, endDate: null, page: "1" },
                              { replace: true }
                            );
                          }}
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                jobs.map((job) => {
                  const slot = job.schedule?.timeSlots?.[0];
                  const name = job.campaignName || `Campaign ${job.campaignId}`;
                  return (
                    <TableRow key={job.id} className="border-zinc-100 dark:border-zinc-800">
                      <TableCell className="max-w-[320px] whitespace-normal px-4 py-3">
                        <div className="whitespace-normal break-words font-medium text-zinc-900 dark:text-zinc-100" title={name}>
                          {name}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-400">{job.campaignId}</div>
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-xs font-medium capitalize text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                          {job.jobType?.replace("_", " ")}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cn(
                          "px-4 py-3 text-xs font-bold tracking-wide",
                          job.action === "ENABLE" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                        )}
                      >
                        {job.action}
                      </TableCell>
                      <TableCell className="px-4 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                        {formatPT(job.executeAt, "MMM dd, yyyy")}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                        {formatPT(job.executeAt, "hh:mm a")}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-zinc-500">
                        {slot ? `${slot.startTime} – ${slot.endTime}` : "—"}
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <span
                          title={job.errorMessage || undefined}
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-xs font-semibold capitalize",
                            statusStyles[job.status] || statusStyles.cancelled
                          )}
                        >
                          {job.status}
                        </span>
                      </TableCell>
                      <TableCell className="w-[320px] min-w-[320px] max-w-[320px] whitespace-normal px-4 py-3 text-xs text-red-600 dark:text-red-400">
                        <div className="break-words" title={job.errorMessage || undefined}>
                          {job.errorMessage || "—"}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-zinc-500">
                        {formatPT(job.createdAt, "MMM dd, yyyy HH:mm")}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Footer: range, page size, pagination */}
        <div className="flex flex-col gap-3 border-t border-zinc-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800">
          <div className="flex items-center gap-3 text-sm text-zinc-500 dark:text-zinc-400">
            <span>
              {total === 0 ? (
                "No jobs"
              ) : (
                <>
                  Showing <span className="font-semibold text-zinc-800 dark:text-zinc-200">{rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()}</span> of{" "}
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">{total.toLocaleString()}</span> jobs
                </>
              )}
            </span>
            <Select
              items={PAGE_SIZE_OPTIONS}
              value={String(limit)}
              onValueChange={(value) => updateParams({ limit: String(value), page: "1" })}
            >
              <SelectTrigger size="sm" className="w-28 cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="cursor-pointer">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="icon-sm" onClick={() => goToPage(1)} disabled={page <= 1} aria-label="First page">
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon-sm" onClick={() => goToPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </Button>

              {pageItems.map((item, idx) =>
                item === "ellipsis" ? (
                  <span key={`e-${idx}`} className="w-8 text-center text-sm text-zinc-400">
                    …
                  </span>
                ) : (
                  <Button
                    key={item}
                    size="sm"
                    variant={item === page ? "default" : "outline"}
                    onClick={() => goToPage(item)}
                    aria-current={item === page ? "page" : undefined}
                    className={cn(
                      "min-w-8 px-2 tabular-nums",
                      item === page && "bg-indigo-600 text-white hover:bg-indigo-600/90"
                    )}
                  >
                    {item}
                  </Button>
                )
              )}

              <Button variant="outline" size="icon-sm" onClick={() => goToPage(page + 1)} disabled={page >= totalPages} aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon-sm" onClick={() => goToPage(totalPages)} disabled={page >= totalPages} aria-label="Last page">
                <ChevronsRight className="h-4 w-4" />
              </Button>

              {totalPages > 7 && (
                <div className="ml-2 flex items-center gap-1.5 text-sm text-zinc-500">
                  <span>Go to</span>
                  <Input
                    type="number"
                    min={1}
                    max={totalPages}
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleJump()}
                    onBlur={() => jumpInput && handleJump()}
                    placeholder={String(page)}
                    className="h-8 w-16 text-center"
                    aria-label="Go to page"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Full reset confirmation — must type RESET */}
      <Dialog
        open={showResetDialog}
        onOpenChange={(open) => {
          if (isDeleting) return;
          setShowResetDialog(open);
          if (!open) setResetConfirmText("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <AlertCircle className="h-5 w-5 text-red-500" />
              Reset all scheduling data?
            </DialogTitle>
            <DialogDescription className="text-sm text-zinc-500">
              This permanently deletes <b>every campaign schedule</b> (all dayparting grids), <b>every scheduled job</b>{" "}
              — past, failed and not yet executed — and clears the job queue in Redis, for all campaigns. Amazon
              connections, users and sessions are kept. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="reset-confirm" className="text-sm text-zinc-600 dark:text-zinc-300">
              Type <span className="font-mono font-semibold">RESET</span> to confirm
            </label>
            <Input
              id="reset-confirm"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="RESET"
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResetDialog(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              onClick={handleReset}
              disabled={isDeleting || resetConfirmText !== "RESET"}
              className="gap-2 bg-red-600 text-white hover:bg-red-700"
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              {isDeleting ? "Resetting…" : "Reset everything"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete-by-date-range confirmation */}
      <Dialog open={showRangeDialog} onOpenChange={(open) => !isDeleting && setShowRangeDialog(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <AlertCircle className="h-5 w-5 text-red-500" />
              Delete jobs for {formatDateRange({ from: draftFrom, to: draftTo })}?
            </DialogTitle>
            <DialogDescription className="text-sm text-zinc-500">
              This permanently deletes <b>every</b> scheduled job executing on these dates (Pacific time) across all
              campaigns — completed, failed and <b>not yet executed</b> — from the database and the job queue.
              Search and status filters are not applied. Active schedules will have their next jobs recreated
              automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRangeDialog(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              onClick={handleDeleteRange}
              disabled={isDeleting || !draftFrom}
              className="gap-2 bg-red-600 text-white hover:bg-red-700"
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {isDeleting ? "Deleting…" : "Delete jobs"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={showDeleteDialog} onOpenChange={(open) => !isDeleting && setShowDeleteDialog(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <AlertCircle className="h-5 w-5 text-red-500" />
              Delete all future jobs?
            </DialogTitle>
            <DialogDescription className="text-sm text-zinc-500">
              This permanently deletes every scheduled job with an execution time later than now, across all
              campaigns. Past jobs are kept for audit.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              onClick={handleDeleteAll}
              disabled={isDeleting}
              className="gap-2 bg-red-600 text-white hover:bg-red-700"
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {isDeleting ? "Deleting…" : "Delete all"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
