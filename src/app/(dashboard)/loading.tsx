import { Skeleton } from "@/components/ui/skeleton";

/** Stands in for any dashboard page until the server has rendered it. */
export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-6" role="status">
      <span className="sr-only">Loading…</span>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-8 w-36 rounded-lg" />
      </div>
      <Skeleton className="h-20 rounded-xl" />
      <div className="flex flex-col divide-y overflow-hidden rounded-xl border">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 px-4 py-3.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-24 max-sm:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}
