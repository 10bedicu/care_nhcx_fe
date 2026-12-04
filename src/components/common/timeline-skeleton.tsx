import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function TimelineCardSkeleton() {
  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-44 max-w-full" />
          <Skeleton className="h-3 w-60 max-w-full" />
        </div>
        <Skeleton className="h-5 w-20 shrink-0" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-4 w-28" />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-9 w-24" />
      </div>
    </Card>
  );
}

export function TimelineSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-busy="true"
      aria-label="Loading timeline"
    >
      {Array.from({ length: count }).map((_, index) => (
        <TimelineCardSkeleton key={index} />
      ))}
      <span className="sr-only">Loading timeline…</span>
    </div>
  );
}

export function EncounterPrereqsSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-busy="true"
      aria-label="Loading encounter"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
        <Skeleton className="h-10 w-28 shrink-0" />
      </div>

      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Skeleton className="size-10 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-52 max-w-full" />
            <Skeleton className="h-4 w-full max-w-sm" />
          </div>
        </div>
        <Skeleton className="h-10 w-full shrink-0 sm:w-44" />
      </Card>

      <TimelineSkeleton count={2} />
      <span className="sr-only">Loading encounter…</span>
    </div>
  );
}
