import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function FieldSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export function FormPrefillSkeleton() {
  return (
    <div
      className="flex flex-col gap-8"
      role="status"
      aria-busy="true"
      aria-label="Loading form data"
    >
      {Array.from({ length: 4 }).map((_, sectionIndex) => (
        <div key={sectionIndex} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Card>
            <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
              <FieldSkeleton />
              <FieldSkeleton />
              <Skeleton className="h-20 w-full sm:col-span-2" />
            </CardContent>
          </Card>
        </div>
      ))}
      <div className="flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:justify-end">
        <Skeleton className="h-10 w-full sm:w-40" />
      </div>
    </div>
  );
}
