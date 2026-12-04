import { AlertCircleIcon } from "lucide-react";
import { CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  hasSectionValidationIssue,
  type SectionValidationCounts,
} from "@/lib/form-card-validation";

export const sectionErrorBorderClass = "border-destructive bg-destructive/5";
export const cardErrorBorderClass = "border-destructive overflow-hidden";

export function FormCardErrorFooter({ message }: { message: string }) {
  return (
    <CardFooter className="items-start gap-2 border-t border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive group-data-[size=sm]/card:pb-2">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{message}</span>
    </CardFooter>
  );
}

export function SectionErrorMessage({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="px-1 text-sm text-destructive">{message}</p>;
}

export function SectionValidationBadges({
  counts,
  requiredLabel,
}: {
  counts: SectionValidationCounts;
  /** Defaults to `"required"`. Use e.g. `"doc required"` for document sections. */
  requiredLabel?: (count: number) => string;
}) {
  if (!hasSectionValidationIssue(counts)) return null;

  const formatRequired =
    requiredLabel ??
    ((count: number) => `${count} required`);

  return (
    <>
      {counts.requiredMissing > 0 && (
        <Badge variant="destructive" className="ml-1">
          {formatRequired(counts.requiredMissing)}
        </Badge>
      )}
      {counts.incomplete > 0 && (
        <Badge variant="destructive" className="ml-1">
          {counts.incomplete} incomplete
        </Badge>
      )}
    </>
  );
}
