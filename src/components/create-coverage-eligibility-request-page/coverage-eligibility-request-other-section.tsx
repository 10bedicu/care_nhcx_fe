import {
  COVERAGE_ELIGIBILITY_REQUEST_PRIORITY_CHOICES,
  COVERAGE_ELIGIBILITY_REQUEST_PURPOSE_CHOICES,
} from "@/types/coverage_eligibility";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Chip } from "@/components/common/chip";
import { CoverageEligibilityRequestPurposeChoice } from "@/types/coverage_eligibility";
import { Input } from "@/components/ui/input";
import { LockIcon } from "lucide-react";
import { UseFormReturn } from "react-hook-form";
import { createCoverageEligibilityRequestFormSchema } from "./schema";
import { z } from "zod";

interface CoverageEligibilityRequestOtherSectionProps {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  /**
   * When set, the purpose field is locked to this value and cannot be changed.
   * Used by the guided flow that drives the form via query params.
   */
  lockedPurpose?: CoverageEligibilityRequestPurposeChoice | null;
}

export function CoverageEligibilityRequestOtherSection({
  form,
  lockedPurpose,
}: CoverageEligibilityRequestOtherSectionProps) {
  const selectedPurposes = form.watch("purpose") || [];

  const handlePurposeChange = (purpose: string) => {
    const currentPurposes = form.getValues("purpose") || [];
    if (
      currentPurposes.includes(
        purpose as CoverageEligibilityRequestPurposeChoice
      )
    ) {
      form.setValue(
        "purpose",
        currentPurposes.filter((p) => p !== purpose)
      );
    } else {
      form.setValue("purpose", [
        ...currentPurposes,
        purpose as CoverageEligibilityRequestPurposeChoice,
      ]);
    }
  };

  const removePurpose = (purposeToRemove: string) => {
    const currentPurposes = form.getValues("purpose") || [];
    form.setValue(
      "purpose",
      currentPurposes.filter((p) => p !== purposeToRemove)
    );
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">Other details</h3>
          <p className="text-sm text-muted-foreground">
            Configure additional coverage eligibility request settings and
            information.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Request Configuration</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Status
                  <span className="-ml-1 text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <Input
                    value={field.value}
                    disabled
                    placeholder="Status will be set automatically"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="priority"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Priority
                  <span className="-ml-1 text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      form.setValue(
                        "priority",
                        value as "stat" | "normal" | "deferred"
                      );
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select priority" />
                    </SelectTrigger>
                    <SelectContent>
                      {COVERAGE_ELIGIBILITY_REQUEST_PRIORITY_CHOICES.map(
                        (choice) => (
                          <SelectItem key={choice} value={choice}>
                            {choice.charAt(0).toUpperCase() + choice.slice(1)}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="purpose"
            render={() => (
              <FormItem className="sm:col-span-2">
                <FormLabel className="flex-wrap">
                  Purpose
                  <span className="-ml-1 text-destructive">*</span>
                  {lockedPurpose && (
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                      <LockIcon className="size-3" aria-hidden="true" />
                      Locked by guided flow
                    </span>
                  )}
                </FormLabel>
                <FormControl>
                  <div className="flex flex-col gap-3">
                    {!lockedPurpose && (
                      <Select value="" onValueChange={handlePurposeChange}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select purpose" />
                        </SelectTrigger>
                        <SelectContent>
                          {COVERAGE_ELIGIBILITY_REQUEST_PURPOSE_CHOICES.map(
                            (choice) => (
                              <SelectItem
                                key={choice}
                                value={choice}
                                disabled={selectedPurposes.includes(choice)}
                              >
                                {choice.charAt(0).toUpperCase() +
                                  choice.slice(1)}
                              </SelectItem>
                            )
                          )}
                        </SelectContent>
                      </Select>
                    )}

                    {selectedPurposes.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {selectedPurposes.map((purpose) => (
                          <Chip
                            key={purpose}
                            variant="blue"
                            onClose={
                              lockedPurpose
                                ? undefined
                                : () => removePurpose(purpose)
                            }
                          >
                            {purpose
                              .split("-")
                              .map(
                                (part) =>
                                  part.charAt(0).toUpperCase() + part.slice(1)
                              )
                              .join(" ")}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </CardContent>
      </Card>
    </section>
  );
}
