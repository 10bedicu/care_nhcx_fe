import { Card, CardContent } from "@/components/ui/card";
import { TrashIcon } from "lucide-react";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { UseFormReturn, useFieldArray } from "react-hook-form";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { createClaimFormSchema } from "./schema";
import { useQuery } from "@tanstack/react-query";
import { apis } from "@/apis";
import { z } from "zod";

interface ClaimRelatedSectionProps {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  /** The claim ID that was injected from the `related` query param. This entry
   * is locked and cannot be removed. */
  lockedClaimId?: string;
}

export function ClaimRelatedSection({
  form,
  lockedClaimId,
}: ClaimRelatedSectionProps) {
  const { fields, remove } = useFieldArray({
    name: "related",
    control: form.control,
  });

  if (fields.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">Related claim</h3>
          <p className="text-sm text-muted-foreground">
            This claim is linked to a prior claim. The details are set
            automatically.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {fields.map((field, index) => {
          const claimId = form.getValues(`related.${index}.claim`);
          const isLocked = claimId === lockedClaimId;
          return (
            <RelatedClaimCard
              key={field.id}
              form={form}
              index={index}
              claimId={claimId}
              isLocked={isLocked}
              onRemove={() => remove(index)}
            />
          );
        })}
      </div>
    </section>
  );
}

interface RelatedClaimCardProps {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  index: number;
  claimId: string;
  isLocked: boolean;
  onRemove: () => void;
}

function RelatedClaimCard({
  form,
  index,
  claimId,
  isLocked,
  onRemove,
}: RelatedClaimCardProps) {
  const { data: claim, isLoading } = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => apis.claim.get(claimId),
    enabled: !!claimId,
    staleTime: 5 * 60 * 1000,
  });

  const claimLabel = claim
    ? `#${claim.id.slice(0, 6)} · ${claim.use} · ${new Date(claim.created_date).toLocaleDateString()}`
    : `#${claimId.slice(0, 6)}…`;

  return (
    <Card size="sm">
      <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name={`related.${index}.claim`}
          render={() => (
            <FormItem className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <FormLabel>Claim</FormLabel>
                {!isLocked && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove related claim"
                    onClick={onRemove}
                  >
                    <TrashIcon className="text-destructive" />
                  </Button>
                )}
              </div>
              <FormControl>
                {isLoading ? (
                  <Skeleton className="h-12 w-full md:h-10" />
                ) : (
                  <Input value={claimLabel} disabled />
                )}
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name={`related.${index}.relationship`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Relationship</FormLabel>
              <FormControl>
                <Input
                  value={field.value?.display ?? field.value?.code ?? ""}
                  disabled
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name={`related.${index}.reference`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Reference</FormLabel>
              <FormControl>
                <Input value={field.value ?? ""} disabled />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </CardContent>
    </Card>
  );
}
