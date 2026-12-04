import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { Checkbox } from "../ui/checkbox";
import { DateTimePicker } from "../ui/date-time-picker";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { UseFormReturn } from "react-hook-form";
import { createClaimFormSchema } from "./schema";
import { z } from "zod";
import Autocomplete from "../ui/autocomplete";

interface ClaimAccidentSectionProps {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
}

const ACCIDENT_TYPES = [
  {
    code: "MVA",
    system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
    display: "Motor vehicle accident",
  },
  {
    code: "SCHOOL",
    system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
    display: "School Accident",
  },
  {
    code: "SPT",
    system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
    display: "Sporting Accident",
  },
  {
    code: "WPA",
    system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
    display: "Workplace accident",
  },
];

export function ClaimAccidentSection({ form }: ClaimAccidentSectionProps) {
  const accidentData = form.watch("accident");
  const isAccidentEnabled = !!accidentData;

  const handleAccidentToggle = (enabled: boolean) => {
    if (enabled) {
      form.setValue("accident", {
        date: new Date().toISOString(),
        type: undefined,
        location: "",
      });
    } else {
      form.setValue("accident", undefined);
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">Add accident details</h3>
          <p className="text-sm text-muted-foreground">
            Add accident details if this claim is related to an accident.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="accident-enabled"
            checked={isAccidentEnabled}
            onCheckedChange={handleAccidentToggle}
          />
          <Label htmlFor="accident-enabled">
            This claim is accident-related
          </Label>
        </div>
      </div>

      {isAccidentEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle>Accident Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="accident.date"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Date
                    <span className="-ml-1 text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <DateTimePicker
                      value={field.value ? new Date(field.value) : undefined}
                      onChange={(value) => {
                        form.setValue(
                          "accident.date",
                          value
                            ? value.toISOString()
                            : new Date().toISOString()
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
              name="accident.type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Type</FormLabel>
                  <FormControl>
                    <Autocomplete
                      options={ACCIDENT_TYPES.map((code) => ({
                        label: code.display,
                        value: code.code,
                      }))}
                      value={field.value?.code}
                      onChange={(value) => {
                        const code = ACCIDENT_TYPES.find(
                          (code) => code.code === value
                        );
                        if (!code) {
                          return;
                        }
                        form.setValue(`accident.type`, code);
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="accident.location"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>Location</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      value={field.value || ""}
                      placeholder="Enter location details"
                      className="min-h-20"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>
              Check the box above if this is an accident-related claim, or skip
              this section.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
}
