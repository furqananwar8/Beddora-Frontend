import { useQuery, keepPreviousData } from "@tanstack/react-query";

interface UseScheduledJobsParams {
  page?: number;
  limit?: number;
  status?: string;
  sortBy?: string;
  sortOrder?: string;
  campaignId?: string;
  search?: string;
  /** YYYY-MM-DD. Alone = single day; with endDate = inclusive range. */
  startDate?: string;
  endDate?: string;
  /** IANA zone the dates are interpreted in. */
  timezone?: string;
}

export interface ScheduledJob {
  id: number;
  campaignId: string;
  campaignName?: string | null;
  profileId: number;
  region: string;
  executeAt: string | null;
  jobType: "slot_start" | "slot_end";
  action: "ENABLE" | "PAUSE";
  status: string;
  errorMessage?: string | null;
  createdAt: string | null;
  completedAt?: string | null;
  schedule: {
    id: number;
    dayOfWeek?: number | null;
    timeSlots?: { startTime: string; endTime: string }[];
    action?: string;
    isActive?: boolean;
  } | null;
}

export interface ScheduledJobsResponse {
  data: ScheduledJob[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export function useScheduledJobs({
  page = 1,
  limit = 20,
  status,
  sortBy,
  sortOrder,
  campaignId,
  search = "",
  startDate,
  endDate,
  timezone,
}: UseScheduledJobsParams = {}) {
  return useQuery<ScheduledJobsResponse>({
    queryKey: ["scheduled-jobs", page, limit, status, sortBy, sortOrder, campaignId, search, startDate, endDate, timezone],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (status) params.set("status", status);
      if (sortBy) params.set("sortBy", sortBy);
      if (sortOrder) params.set("sortOrder", sortOrder);
      if (campaignId) params.set("campaignId", campaignId);
      if (search) params.set("search", search);
      if (startDate) params.set("startDate", startDate);
      if (startDate && endDate && endDate !== startDate) params.set("endDate", endDate);
      if (startDate && timezone) params.set("timezone", timezone);

      // `signal` lets react-query abort the request when the key changes
      // (e.g. rapid page clicks), so stale responses never pile up.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/campaigns/scheduled-jobs?${params}`, {
        credentials: "include",
        headers: { "Cache-Control": "no-cache" },
        signal,
      });
      if (!res.ok) throw new Error("Failed to fetch scheduled jobs");

      return res.json();
    },
    // Keep the previous page on screen while the next one loads instead of
    // unmounting the table (exposed via `isPlaceholderData`).
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: 1,
  });
}
