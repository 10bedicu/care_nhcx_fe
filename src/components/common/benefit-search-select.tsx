import { type ComponentProps, useEffect, useRef, useState } from "react";

import Autocomplete from "../ui/autocomplete";
import { Badge } from "../ui/badge";
import { Coding } from "@/types/base";
import { InsurancePlanBenefit } from "@/types/insurance_plan";
import { apis } from "@/apis";
import { useDebounce } from "@/hooks/use-debounce";
import { useQuery } from "@tanstack/react-query";

type BenefitSearchSelectProps = {
  insurancePlanId: string | null;
  value: Coding | undefined;
  /** Used to distinguish benefits that share the same procedure code. */
  categoryCode?: string;
  categoryDisplay?: string;
  onSelect: (benefit: InsurancePlanBenefit) => void;
  disabled?: boolean;
};

type BenefitSelectOption = ComponentProps<
  typeof Autocomplete
>["options"][number];

function formatBenefitLabel(
  typeCode: string,
  typeDisplay: string,
  categoryCode?: string,
  categoryDisplay?: string,
) {
  const procedure = `${typeCode} · ${typeDisplay}`;
  if (categoryCode || categoryDisplay) {
    const category = [categoryCode, categoryDisplay].filter(Boolean).join(" · ");
    return `${category} · ${procedure}`;
  }
  return procedure;
}

function BenefitOption({
  typeCode,
  typeDisplay,
  categoryCode,
  categoryDisplay,
}: {
  typeCode: string;
  typeDisplay: string;
  categoryCode?: string;
  categoryDisplay?: string;
}) {
  const hasCategory = Boolean(categoryCode || categoryDisplay);
  return (
    <span className="flex min-w-0 flex-col items-start gap-1 py-0.5">
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {typeCode}
        </span>
        <span className="min-w-0 text-sm wrap-anywhere">{typeDisplay}</span>
      </span>
      {hasCategory && (
        <Badge
          variant="secondary"
          size="sm"
          className="max-w-full shrink items-baseline justify-start text-left whitespace-normal"
        >
          {categoryCode && (
            <span className="shrink-0 font-mono">{categoryCode}</span>
          )}
          {categoryDisplay && (
            <span className="min-w-0 wrap-anywhere">{categoryDisplay}</span>
          )}
        </Badge>
      )}
    </span>
  );
}

/**
 * Searches InsurancePlanBenefit records instead of a FHIR valueset.
 * Requires insurancePlanId (derived from the focal policy's plan lookup).
 *
 * Maps benefit.id internally as the option key.
 * Calls onSelect with the full InsurancePlanBenefit so the parent can
 * auto-populate category, program_code, etc.
 */
export default function BenefitSearchSelect({
  insurancePlanId,
  value,
  categoryCode,
  categoryDisplay,
  onSelect,
  disabled,
}: BenefitSearchSelectProps) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 400);

  const byId = useRef<Map<string, InsurancePlanBenefit>>(new Map());
  const byCode = useRef<Map<string, InsurancePlanBenefit>>(new Map());

  const { data, isFetching } = useQuery({
    queryKey: ["insurancePlanBenefit", "list", insurancePlanId, debouncedSearch],
    queryFn: () =>
      apis.insurancePlanBenefit.list({
        insurance_plan: insurancePlanId!,
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        limit: 20,
      }),
    enabled: Boolean(insurancePlanId),
    staleTime: 2 * 60 * 1000,
  });

  useEffect(() => {
    data?.results?.forEach((b) => {
      byId.current.set(b.id, b);
      byCode.current.set(b.type_code, b);
    });
  }, [data]);

  const results = data?.results ?? [];

  const isImplantCode = (code: string) => code.toUpperCase().startsWith("IMP");

  const options: BenefitSelectOption[] = results.map((b) => {
    const implant = isImplantCode(b.type_code);
    return {
      label: formatBenefitLabel(
        b.type_code,
        b.type_display,
        b.coverage_type_code,
        b.coverage_type_display,
      ),
      display: (
        <BenefitOption
          typeCode={b.type_code}
          typeDisplay={b.type_display}
          categoryCode={b.coverage_type_code}
          categoryDisplay={b.coverage_type_display}
        />
      ),
      value: b.id,
      disabled: implant,
      disabledReason: implant
        ? "Implants can't be selected directly. Select the respective procedure to add the implant."
        : undefined,
    };
  });

  const selectedId = value?.code
    ? (results.find(
        (b) =>
          b.type_code === value.code &&
          (!categoryCode || b.coverage_type_code === categoryCode),
      )?.id ?? null)
    : null;

  // When the current value isn't in the page of results, add a synthetic option
  // so the control still shows the selected display text
  if (value?.code && !selectedId) {
    options.unshift({
      label: formatBenefitLabel(
        value.code,
        value.display ?? value.code,
        categoryCode,
        categoryDisplay,
      ),
      display: (
        <BenefitOption
          typeCode={value.code}
          typeDisplay={value.display ?? value.code}
          categoryCode={categoryCode}
          categoryDisplay={categoryDisplay}
        />
      ),
      value: `__existing__${value.code}__${categoryCode ?? ""}`,
    });
  }

  const effectiveValue =
    selectedId ??
    (value?.code ? `__existing__${value.code}__${categoryCode ?? ""}` : undefined);

  return (
    <Autocomplete
      options={options}
      value={effectiveValue}
      onChange={(id) => {
        const benefit = byId.current.get(id);
        if (benefit) {
          onSelect(benefit);
        }
      }}
      onSearch={setSearch}
      disabled={disabled || !insurancePlanId}
      placeholder={
        insurancePlanId ? "Search procedures…" : "Select an insurance first"
      }
      noOptionsMessage={
        insurancePlanId ? "No procedures found" : "Select an insurance to search procedures"
      }
      isLoading={
        Boolean(insurancePlanId) && (isFetching || search !== debouncedSearch)
      }
    />
  );
}
