import {
  CLAIM_PRIORITY_CHOICES,
  CLAIM_USE_CHOICES,
  ClaimUseChoice,
} from "@/types/claim";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { LockIcon } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { DateTimePicker } from "../ui/date-time-picker";
import { Input } from "@/components/ui/input";
import { UseFormReturn } from "react-hook-form";
import ValuesetSelect from "@/components/common/valueset-select";
import { createClaimFormSchema } from "./schema";
import { z } from "zod";

interface ClaimOtherSectionProps {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  /**
   * When set, the use field is locked to this value and rendered as
   * read-only. Used by the guided flow that drives the form via query params.
   */
  lockedUse?: ClaimUseChoice | null;
}

const CLAIM_USE_LABELS: Record<ClaimUseChoice, string> = {
  claim: "Claim",
  preauthorization: "Pre-Authorization",
  predetermination: "Predetermination",
};


export function ClaimOtherSection({ form, lockedUse }: ClaimOtherSectionProps) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">Other details</h3>
          <p className="text-sm text-muted-foreground">
            Configure additional claim settings and billing information.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Claim Configuration</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="use"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="flex-wrap">
                  Use
                  <span className="-ml-1 text-destructive">*</span>
                  {lockedUse && (
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                      <LockIcon className="size-3" aria-hidden="true" />
                      Locked by guided flow
                    </span>
                  )}
                </FormLabel>
                <FormControl>
                  {lockedUse ? (
                    <Input
                      value={CLAIM_USE_LABELS[lockedUse] ?? lockedUse}
                      disabled
                    />
                  ) : (
                    <Select
                      value={field.value}
                      onValueChange={(value) => {
                        form.setValue(
                          "use",
                          value as
                            | "claim"
                            | "preauthorization"
                            | "predetermination"
                        );
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select use type" />
                      </SelectTrigger>
                      <SelectContent>
                        {CLAIM_USE_CHOICES.map((choice) => (
                          <SelectItem key={choice} value={choice}>
                            {CLAIM_USE_LABELS[choice] ?? choice}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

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
                      {CLAIM_PRIORITY_CHOICES.map((choice) => (
                        <SelectItem key={choice} value={choice}>
                          {choice.charAt(0).toUpperCase() + choice.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Type
                  <span className="-ml-1 text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <ValuesetSelect
                    system="system-claim-type"
                    value={field.value}
                    onSelect={(value) => {
                      form.setValue("type", value);
                    }}
                    disabled={true}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="billable_period.start"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Billable Period Start</FormLabel>
                <FormControl>
                  <DateTimePicker
                    value={field.value ? new Date(field.value) : undefined}
                    onChange={(value) => {
                      form.setValue(
                        "billable_period.start",
                        value ? value.toISOString() : undefined
                      );
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="billable_period.end"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Billable Period End</FormLabel>
                <FormControl>
                  <DateTimePicker
                    value={field.value ? new Date(field.value) : undefined}
                    onChange={(value) => {
                      form.setValue(
                        "billable_period.end",
                        value ? value.toISOString() : undefined
                      );
                    }}
                  />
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
