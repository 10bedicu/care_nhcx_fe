import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type LoadingSpinnerProps = {
  className?: string;
  label?: string;
  size?: "sm" | "md" | "lg";
};

const sizeClasses = {
  sm: "size-4",
  md: "size-6",
  lg: "size-10",
} as const;

export function LoadingSpinner({
  className,
  label,
  size = "md",
}: LoadingSpinnerProps) {
  return (
    <div
      role={label ? "status" : undefined}
      className={cn(
        "flex flex-col items-center justify-center gap-2 text-center",
        className,
      )}
    >
      {/* With a label the wrapper announces the state, so the icon is decorative. */}
      <Spinner
        aria-hidden={label ? true : undefined}
        className={cn("text-primary", sizeClasses[size])}
      />
      {label ? (
        <p className="text-sm text-muted-foreground">{label}</p>
      ) : null}
    </div>
  );
}

export function InlineLoading({
  label = "Loading…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 text-xs text-muted-foreground",
        className,
      )}
    >
      <Spinner aria-hidden="true" className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}
