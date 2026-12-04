import { ReactNode, useMemo, useState } from "react";

import Autocomplete from "@/components/ui/autocomplete";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  STRUCTURED_RESOURCE_TYPES,
  getStructuredResourceTypeDef,
  StructuredResourceTypeDef,
} from "./structured-resources";
import { UseFormReturn } from "react-hook-form";
import { createClaimFormSchema } from "./schema";
import { useGlobalStore } from "@/hooks/use-global-store";
import { z } from "zod";

const USER_EDIT = { shouldDirty: true, shouldValidate: true } as const;

type ClaimForm = UseFormReturn<z.infer<typeof createClaimFormSchema>>;

export type SupportingInfoValueMode = "comment" | "attachment" | "record";

type SupportingInfoEntry = z.infer<
  typeof createClaimFormSchema
>["supporting_info"][number];

export function deriveSupportingInfoMode(
  info: SupportingInfoEntry | undefined,
): SupportingInfoValueMode {
  if (info?.value_resource) return "record";
  if (info?.value_attachment || info?.value_file) return "attachment";
  return "comment";
}

const MODE_LABELS: Record<SupportingInfoValueMode, string> = {
  comment: "Comment",
  attachment: "Attachment",
  record: "Record",
};

function clearAllValues(form: ClaimForm, mainInfoIndex: number) {
  form.setValue(
    `supporting_info.${mainInfoIndex}.value_string`,
    undefined,
    USER_EDIT,
  );
  form.setValue(
    `supporting_info.${mainInfoIndex}.value_attachment`,
    undefined,
    USER_EDIT,
  );
  form.setValue(
    `supporting_info.${mainInfoIndex}.value_file`,
    undefined,
    USER_EDIT,
  );
  form.setValue(
    `supporting_info.${mainInfoIndex}.value_resource`,
    undefined,
    USER_EDIT,
  );
}

function ResourceInstanceSelect({
  typeDef,
  patientId,
  encounterId,
  value,
  onChange,
}: {
  typeDef: StructuredResourceTypeDef;
  patientId: string;
  encounterId?: string;
  value?: string;
  onChange: (resourceId: string) => void;
}) {
  const { options, isLoading } = typeDef.useOptions(patientId, encounterId);

  const mergedOptions = useMemo(() => {
    if (!value || options.some((option) => option.value === value)) {
      return options;
    }
    return [
      ...options,
      { value, label: `${typeDef.label} #${value.slice(0, 5)}` },
    ];
  }, [options, value, typeDef.label]);

  return (
    <Autocomplete
      options={mergedOptions}
      value={value}
      onChange={onChange}
      isLoading={isLoading}
      placeholder={`Select ${typeDef.label.toLowerCase()}…`}
      noOptionsMessage={`No ${typeDef.label.toLowerCase()} found`}
    />
  );
}

function StructuredResourcePicker({
  form,
  mainInfoIndex,
}: {
  form: ClaimForm;
  mainInfoIndex: number;
}) {
  const { getStore } = useGlobalStore();
  const patientId = getStore<string>("patientId") ?? "";
  const encounterId = getStore<string>("encounterId") ?? undefined;

  const valueResource = form.watch(
    `supporting_info.${mainInfoIndex}.value_resource`,
  );
  const [selectedType, setSelectedType] = useState<string | undefined>(
    valueResource?.resource_type,
  );
  const selectedDef = getStructuredResourceTypeDef(selectedType);

  const handleSelectInstance = (resourceId: string) => {
    if (!selectedType) return;
    clearAllValues(form, mainInfoIndex);
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_resource`,
      { resource_type: selectedType, resource_id: resourceId },
      USER_EDIT,
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <Autocomplete
        options={STRUCTURED_RESOURCE_TYPES.map((def) => ({
          label: def.label,
          value: def.type,
        }))}
        value={selectedType}
        onChange={(type) => {
          setSelectedType(type);
          form.setValue(
            `supporting_info.${mainInfoIndex}.value_resource`,
            undefined,
            USER_EDIT,
          );
        }}
        placeholder="Select record type…"
      />
      {selectedDef && (
        <ResourceInstanceSelect
          key={selectedDef.type}
          typeDef={selectedDef}
          patientId={patientId}
          encounterId={encounterId}
          value={valueResource?.resource_id}
          onChange={handleSelectInstance}
        />
      )}
    </div>
  );
}

/**
 * Mode toggle + value inputs for a single supporting-info entry. The text and
 * attachment inputs are supplied by the caller (they differ between the
 * plan-level and item-level cards); the structured-resource picker is shared.
 */
export function SupportingInfoValueControls({
  form,
  mainInfoIndex,
  renderComment,
  renderAttachment,
}: {
  form: ClaimForm;
  mainInfoIndex: number;
  renderComment: () => ReactNode;
  renderAttachment: () => ReactNode;
}) {
  const info = form.watch(`supporting_info.${mainInfoIndex}`);
  const [mode, setMode] = useState<SupportingInfoValueMode>(() =>
    deriveSupportingInfoMode(info),
  );

  const switchMode = (next: SupportingInfoValueMode) => {
    if (next === mode) return;
    clearAllValues(form, mainInfoIndex);
    setMode(next);
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Switching mode clears the entered value, so moving focus with the
          arrow keys must not activate a tab. */}
      <Tabs
        value={mode}
        activationMode="manual"
        onValueChange={(value) => switchMode(value as SupportingInfoValueMode)}
      >
        <TabsList>
          {(Object.keys(MODE_LABELS) as SupportingInfoValueMode[]).map(
            (value) => (
              <TabsTrigger key={value} value={value}>
                {MODE_LABELS[value]}
              </TabsTrigger>
            ),
          )}
        </TabsList>
      </Tabs>

      <div>
        {mode === "comment" && renderComment()}
        {mode === "attachment" && renderAttachment()}
        {mode === "record" && (
          <StructuredResourcePicker form={form} mainInfoIndex={mainInfoIndex} />
        )}
      </div>
    </div>
  );
}
