import {
  AlertCircleIcon,
  ChevronRightIcon,
  FileIcon,
  LockIcon,
  PaperclipIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  FormCardErrorFooter,
  SectionErrorMessage,
  SectionValidationBadges,
  cardErrorBorderClass,
  sectionErrorBorderClass,
} from "@/components/common/form-card-error";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { UseFormReturn, useController, useFieldArray } from "react-hook-form";
import {
  buildBenefitConditionErrors,
  buildCrossItemErrors,
  countImplantLineItemsForParent,
  findExistingImplantItemIndex,
  getLinkedImplantsForParent,
  getQualifierTypeByCode,
  isModifierRequired,
  normalizeImplantItemsFromPrefill,
} from "@/lib/benefit-item-validation";
import {
  getCardSectionValidationCounts,
  getCeDiagnosisCardError,
  getCeSupportingInfoCardError,
  getSectionVirtualErrorMessage,
  hasSectionValidationIssue,
  syncVirtualFormErrorFromForm,
} from "@/lib/form-card-validation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import Autocomplete from "../ui/autocomplete";
import { Chip } from "@/components/common/chip";
import { Badge } from "../ui/badge";
import BenefitSearchSelect from "../common/benefit-search-select";
import { Button } from "../ui/button";
import { Coding } from "@/types/base";
import { InlineLoading } from "@/components/common/loading-spinner";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import ValuesetSelect from "../common/valueset-select";
import { apis } from "@/apis";
import {
  ALLOWED_UPLOAD_ACCEPT,
  ALLOWED_UPLOAD_LABEL,
  cn,
  isAllowedUploadFile,
  toast,
} from "@/lib/utils";
import { createCoverageEligibilityRequestFormSchema } from "./schema";
import { z } from "zod";

interface CoverageEligibilityRequestItemSectionProps {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  /** Encounter diagnoses pre-mapped to the form's diagnosis shape, injected into every new item. */
  defaultItemDiagnoses?: {
    diagnosis_reference?: string;
    diagnosis_code?: { system: string; code: string; display?: string };
  }[];
  /** When adding items to an auth-requirements CE, only benefits with enhancement allowed are permitted. */
  requireEnhancementAllowed?: boolean;
  /** Sequences of items prefilled from the linked CE — exempt from enhancement validation. */
  prefilledItemSequences?: Set<number>;
  /**
   * Sequences of already-approved items that must be locked from editing and
   * removal (enhancement flow). New items can still be added around them.
   */
  lockedItemSequences?: Set<number>;
}

const BENEFIT_CATEGORY_SYSTEM =
  "https://nrces.in/ndhm/fhir/r4/ValueSet/ndhm-benefitcategory";
const PROCEDURE_CODE_SYSTEM =
  "https://nrces.in/ndhm/fhir/r4/CodeSystem/ndhm-procedures-code";

export function CoverageEligibilityRequestItemSection({
  form,
  defaultItemDiagnoses = [],
  requireEnhancementAllowed = false,
  prefilledItemSequences,
  lockedItemSequences,
}: CoverageEligibilityRequestItemSectionProps) {
  const { fields, replace } = useFieldArray({
    name: "item",
    control: form.control,
  });

  type FormValues = z.infer<typeof createCoverageEligibilityRequestFormSchema>;

  // Linked CE prefill stores items in form defaultValues via reset(). Without
  // syncing defaults after item mutations, a new row at a recycled index
  // rehydrates from the removed prefilled item's default snapshot.
  const syncItemArrayDefaults = useCallback(
    (items: FormValues["item"]) => {
      form.reset(
        { ...form.getValues(), item: items },
        {
          keepDefaultValues: false,
          keepDirty: true,
          keepErrors: true,
          keepIsSubmitted: true,
          keepSubmitCount: true,
          keepTouched: true,
        },
      );
    },
    [form],
  );

  const applyItemArrayUpdate = useCallback(
    (items: FormValues["item"]) => {
      replace(items);
      syncItemArrayDefaults(items);
    },
    [replace, syncItemArrayDefaults],
  );

  const createEmptyItem = (
    sequence: number,
    supportingInfoSequences: number[],
  ) => ({
    sequence,
    category: undefined as unknown as Coding,
    product_or_service: undefined as Coding | undefined,
    modifier: [] as Coding[],
    quantity: { value: 1 },
    diagnosis: defaultItemDiagnoses.map((d) => ({ ...d })),
    supporting_info_sequence: supportingInfoSequences,
  });

  const selectedInsurances = form.watch("insurance");
  const focalPolicy =
    selectedInsurances?.find((i) => i.focal)?.policy ??
    selectedInsurances?.[0]?.policy;

  const { data: planListData, isLoading: isPlanLoading } = useQuery({
    queryKey: ["insurancePlan", "list", focalPolicy?.sno],
    queryFn: () =>
      apis.insurancePlan.list({
        identifier_value: "100155-IN2910001986", // FIXME: replace with focalPolicy!.sno
      }),
    enabled: Boolean(focalPolicy?.sno),
    staleTime: 5 * 60 * 1000,
  });

  const planId = planListData?.results?.[0]?.id ?? null;
  const watchedItems = form.watch("item");

  useEffect(() => {
    const items = form.getValues("item") ?? [];
    if (items.length === 0) return;
    const normalized = normalizeImplantItemsFromPrefill(items);
    const serialize = (list: typeof items) =>
      JSON.stringify(
        list.map((it) => [
          it.sequence,
          it._implant_parent_sequence,
          it._implant_code,
          (it.modifier ?? []).map((m) => m.code),
          it.product_or_service?.code,
        ]),
      );
    if (serialize(normalized) !== serialize(items)) {
      applyItemArrayUpdate(normalized);
    }
  }, [watchedItems, form, applyItemArrayUpdate]);

  const productCodesKey = fields
    .map(
      (_, index) => form.watch(`item.${index}.product_or_service`)?.code ?? "",
    )
    .join("|");

  const productCodes = useMemo(
    () => [...new Set(productCodesKey.split("|").filter(Boolean))],
    [productCodesKey],
  );

  const benefitDetailQueries = useQueries({
    queries: productCodes.map((code) => ({
      queryKey: ["insurancePlanBenefit", "lookup", planId, code],
      queryFn: () =>
        apis.insurancePlanBenefit.lookup({
          insurance_plan: planId!,
          type_code: code,
        }),
      enabled: Boolean(planId && code),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const benefitDetailsByCode = useMemo(() => {
    const map = new Map<
      string,
      (typeof benefitDetailQueries)[number]["data"]
    >();
    productCodes.forEach((code, index) => {
      map.set(code, benefitDetailQueries[index]?.data);
    });
    return map;
  }, [productCodes, benefitDetailQueries]);

  const crossItemErrorsByIndex = useMemo(() => {
    const validationItems = fields.map((_, index) => ({
      sequence: form.getValues(`item.${index}.sequence`),
      product_or_service: form.getValues(`item.${index}.product_or_service`),
      modifier: form.getValues(`item.${index}.modifier`),
      _implant_parent_sequence: form.getValues(
        `item.${index}._implant_parent_sequence`,
      ),
    }));
    return buildCrossItemErrors(validationItems, benefitDetailsByCode, {
      requireEnhancementAllowed,
      enhancementExemptSequences: prefilledItemSequences,
    });
  }, [
    fields,
    watchedItems,
    benefitDetailsByCode,
    requireEnhancementAllowed,
    prefilledItemSequences,
    form,
  ]);

  // Adds an auto-generated, locked line item for a selected implant.
  // The implant code becomes the new item's product/service; the item is
  // linked back to its parent so it can be removed when the parent changes.
  const addImplantLineItem = (parentIndex: number, implant: Coding) => {
    const parentSequence = form.getValues(`item.${parentIndex}.sequence`);
    const parentCategory = form.getValues(`item.${parentIndex}.category`);
    const allItems = form.getValues("item") ?? [];
    const existingIndex = findExistingImplantItemIndex(
      allItems,
      parentSequence,
      implant.code,
    );
    if (existingIndex >= 0) {
      const existing = allItems[existingIndex];
      if (
        existing._implant_parent_sequence === parentSequence &&
        existing._implant_code === implant.code
      ) {
        return;
      }
      form.setValue(
        `item.${existingIndex}._implant_parent_sequence`,
        parentSequence,
        { shouldDirty: false },
      );
      form.setValue(`item.${existingIndex}._implant_code`, implant.code, {
        shouldDirty: false,
      });
      void form.trigger("item");
      return;
    }
    const existingSupportingInfo = form.getValues("supporting_info") ?? [];
    const allSupportingInfoSequences = existingSupportingInfo.map(
      (s) => s.sequence,
    );
    const nextSequence =
      Math.max(0, ...allItems.map((f) => f.sequence ?? 0)) + 1;
    applyItemArrayUpdate([
      ...allItems,
      {
        sequence: nextSequence,
        category: parentCategory,
        product_or_service: implant,
        modifier: [],
        quantity: { value: 1 },
        diagnosis: defaultItemDiagnoses.map((d) => ({ ...d })),
        supporting_info_sequence: allSupportingInfoSequences,
        _implant_parent_sequence: parentSequence,
        _implant_code: implant.code,
      },
    ]);
    void form.trigger("item");
  };

  // Removes the auto-generated line item associated with a given parent item
  // and implant code (no-op when none exists).
  const removeImplantLineItem = (
    parentSequence: number,
    implantCode: string,
  ) => {
    const allItems = form.getValues("item") ?? [];
    const targetIndex = allItems.findIndex(
      (it) =>
        it._implant_parent_sequence === parentSequence &&
        it._implant_code === implantCode,
    );
    if (targetIndex >= 0) {
      applyItemArrayUpdate(allItems.filter((_, i) => i !== targetIndex));
      void form.trigger("item");
    }
  };

  // Removes a line item along with every implant line item it generated.
  const removeItemAndImplants = (index: number) => {
    const allItems = form.getValues("item") ?? [];
    const parentSequence = allItems[index]?.sequence;
    const indexesToRemove = new Set<number>([index]);
    if (parentSequence != null) {
      allItems.forEach((it, i) => {
        if (it._implant_parent_sequence === parentSequence) {
          indexesToRemove.add(i);
        }
      });
    }
    applyItemArrayUpdate(allItems.filter((_, i) => !indexesToRemove.has(i)));
    void form.trigger("item");
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">
            Add coverage eligibility request items
          </h3>
          <p className="text-sm text-muted-foreground">
            Add all applicable items to the coverage eligibility request.
          </p>
        </div>
      </div>

      {focalPolicy?.sno && isPlanLoading && (
        <div className="rounded-md border border-dashed bg-muted/50 px-4 py-3">
          <InlineLoading label="Loading insurance plan details for procedure search…" />
        </div>
      )}

      <div className="flex flex-col gap-3">
        {fields.map((row, index) => {
          const conditionErrors = form.watch(`item.${index}._condition_errors`);
          const mandatoryDiagnosisError = form.watch(
            `item.${index}._mandatory_diagnosis_error`,
          );
          const mandatorySupportingInfoError = form.watch(
            `item.${index}._mandatory_supporting_info_error`,
          );
          const crossItemErrorsKey =
            crossItemErrorsByIndex.get(index)?.join(" • ") ?? "";
          const isImplantItem = Boolean(
            form.watch(`item.${index}._implant_parent_sequence`),
          );
          const itemSequence = form.watch(`item.${index}.sequence`);
          const isLocked =
            itemSequence != null &&
            !isImplantItem &&
            !!lockedItemSequences?.has(itemSequence);
          const hasAnyError =
            !!conditionErrors ||
            !!crossItemErrorsKey ||
            !!mandatoryDiagnosisError ||
            !!mandatorySupportingInfoError;
          return (
            <Card
              key={row.id}
              className={cn(hasAnyError && cardErrorBorderClass)}
            >
              {isLocked && (
                <div className="flex flex-wrap items-center gap-2 border-b px-6 py-3">
                  <Badge variant="green">Approved</Badge>
                  <span className="flex min-w-0 items-start gap-1 text-xs text-muted-foreground">
                    <LockIcon
                      className="mt-0.5 size-3 shrink-0"
                      aria-hidden="true"
                    />
                    Approved in the pre-authorization, this item can&apos;t be
                    edited or removed.
                  </span>
                </div>
              )}
              <CardHeader className="flex-row items-start gap-2">
                <FormField
                  key={`product-${row.id}`}
                  control={form.control}
                  name={`item.${index}.product_or_service`}
                  render={({ field }) => {
                    const isProductLocked = !!field.value?.code;
                    return (
                      <>
                        <FormItem className="min-w-0 flex-1">
                          <FormLabel>
                            Product or Service
                            <span className="-ml-1 text-destructive">*</span>
                          </FormLabel>
                          <FormControl>
                            <BenefitSearchSelect
                              key={row.id}
                              insurancePlanId={planId}
                              value={field.value}
                              categoryCode={
                                form.watch(`item.${index}.category`)?.code
                              }
                              categoryDisplay={
                                form.watch(`item.${index}.category`)?.display
                              }
                              onSelect={(benefit) => {
                                form.setValue(
                                  `item.${index}.product_or_service`,
                                  {
                                    system: PROCEDURE_CODE_SYSTEM,
                                    code: benefit.type_code,
                                    display: benefit.type_display,
                                  },
                                  { shouldValidate: true, shouldDirty: true },
                                );
                                form.setValue(
                                  `item.${index}.category`,
                                  {
                                    system: BENEFIT_CATEGORY_SYSTEM,
                                    code: benefit.coverage_type_code,
                                    display: benefit.coverage_type_display,
                                  },
                                  { shouldValidate: true, shouldDirty: true },
                                );
                              }}
                              disabled={isProductLocked}
                            />
                          </FormControl>
                          {isProductLocked && (
                            <FormDescription>
                              {isImplantItem
                                ? "Auto-added implant. Manage it from the originating item."
                                : isLocked
                                  ? "Approved in the pre-authorisation. This item can't be edited or removed."
                                  : "Product is locked. Remove this item and add a new one to change it."}
                            </FormDescription>
                          )}
                          <FormMessage />
                        </FormItem>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove item"
                          onClick={() => {
                            removeItemAndImplants(index);
                          }}
                          className={cn(
                            (isImplantItem || isLocked) && "hidden",
                          )}
                          disabled={isLocked}
                        >
                          <TrashIcon className="text-destructive" />
                        </Button>
                      </>
                    );
                  }}
                />
              </CardHeader>
              <CardContent
                className={cn(
                  "flex flex-col gap-4",
                  isLocked && "pointer-events-none select-none",
                )}
              >
                <FormField
                  control={form.control}
                  name={`item.${index}.category`}
                  render={({ field }) => {
                    const hasProduct = Boolean(
                      form.watch(`item.${index}.product_or_service`)?.code,
                    );
                    return (
                      <FormItem>
                        <FormLabel>
                          Category
                          <span className="-ml-1 text-destructive">*</span>
                        </FormLabel>
                        <FormControl>
                          <ValuesetSelect
                            system="system-coverage-eligibility-request-item-category"
                            value={field.value}
                            onSelect={(value) => {
                              form.setValue(`item.${index}.category`, value, {
                                shouldValidate: true,
                                shouldDirty: true,
                              });
                            }}
                            disabled={hasProduct}
                          />
                        </FormControl>
                        {hasProduct && (
                          <FormDescription>
                            Auto-set from selected benefit
                          </FormDescription>
                        )}
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                <ModifierField
                  form={form}
                  index={index}
                  planId={planId}
                  disabled={isImplantItem}
                  onImplantAdd={(implant) => addImplantLineItem(index, implant)}
                  onImplantRemove={(parentSequence, implantCode) =>
                    removeImplantLineItem(parentSequence, implantCode)
                  }
                />

                <AddDiagnosisSection
                  form={form}
                  index={index}
                  disabled={isLocked}
                />
                <AddSupportingInfoSection
                  form={form}
                  index={index}
                  disabled={isLocked}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name={`item.${index}.quantity.value`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Quantity Value
                          <span className="-ml-1 text-destructive">*</span>
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            value={field.value || ""}
                            onChange={(e) => {
                              form.setValue(
                                `item.${index}.quantity.value`,
                                e.target.value ? parseFloat(e.target.value) : 0,
                                { shouldValidate: true, shouldDirty: true },
                              );
                            }}
                            placeholder="Enter quantity"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name={`item.${index}.quantity.unit`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Quantity Unit</FormLabel>
                        <FormControl>
                          <ValuesetSelect
                            system="system-ucum-units"
                            value={field.value}
                            onSelect={(value) => {
                              form.setValue(
                                `item.${index}.quantity.unit`,
                                value,
                                {
                                  shouldValidate: true,
                                  shouldDirty: true,
                                },
                              );
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <CEItemValidationEffects
                  form={form}
                  index={index}
                  planId={planId}
                  crossItemErrorsKey={crossItemErrorsKey}
                />
              </CardContent>
              {hasAnyError && (
                <CardFooter className="flex-col items-start gap-2 border-t border-destructive/30 bg-destructive/10 px-6 py-3 text-sm text-destructive">
                  {mandatoryDiagnosisError && (
                    <ItemErrorLine>{mandatoryDiagnosisError}</ItemErrorLine>
                  )}
                  {mandatorySupportingInfoError && (
                    <ItemErrorLine>{mandatorySupportingInfoError}</ItemErrorLine>
                  )}
                  {conditionErrors &&
                    conditionErrors
                      .split(" • ")
                      .map((err, i) => (
                        <ItemErrorLine key={i}>{err}</ItemErrorLine>
                      ))}
                </CardFooter>
              )}
            </Card>
          );
        })}

        <FormField
          control={form.control}
          name="item"
          render={() => (
            <FormItem>
              <FormControl>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => {
                    const existingSupportingInfo =
                      form.getValues("supporting_info") ?? [];
                    const allSupportingInfoSequences =
                      existingSupportingInfo.map((s) => s.sequence);
                    const existingItems = form.getValues("item") ?? [];
                    const nextSequence =
                      Math.max(
                        0,
                        ...existingItems.map((item) => item.sequence ?? 0),
                      ) + 1;
                    applyItemArrayUpdate([
                      ...existingItems,
                      createEmptyItem(nextSequence, allSupportingInfoSequences),
                    ]);
                    void form.trigger("item");
                  }}
                >
                  <PlusIcon />
                  Add Item
                </Button>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </section>
  );
}

function ItemErrorLine({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </div>
  );
}

function ModifierField({
  form,
  index,
  planId,
  disabled = false,
  onImplantAdd,
  onImplantRemove,
}: {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  index: number;
  planId: string | null;
  /** When true (auto-generated implant line items), the modifier UI is hidden. */
  disabled?: boolean;
  /** Called when an implant-type qualifier is selected on this item. */
  onImplantAdd?: (implant: Coding) => void;
  /** Called when an implant-type qualifier is removed from this item. */
  onImplantRemove?: (parentSequence: number, implantCode: string) => void;
}) {
  const productCode = form.watch(`item.${index}.product_or_service`)?.code;
  const parentSequence = form.watch(`item.${index}.sequence`);
  const rawAllItems = form.watch("item");

  const linkedImplants = useMemo(() => {
    const allItems = rawAllItems ?? [];
    if (parentSequence == null) return [];
    return getLinkedImplantsForParent(allItems, parentSequence);
  }, [rawAllItems, parentSequence]);

  const { data: benefitDetail, isLoading } = useQuery({
    queryKey: ["insurancePlanBenefit", "lookup", planId, productCode],
    queryFn: () =>
      apis.insurancePlanBenefit.lookup({
        insurance_plan: planId!,
        type_code: productCode!,
      }),
    enabled: Boolean(planId && productCode),
    staleTime: 5 * 60 * 1000,
  });

  const qualifierTypeByCode = useMemo(
    () => getQualifierTypeByCode(benefitDetail),
    [benefitDetail],
  );

  const qualifiers = useMemo<Coding[]>(() => {
    if (!benefitDetail?.costs) return [];
    const seen = new Set<string>();
    const result: Coding[] = [];
    for (const cost of benefitDetail.costs) {
      for (const q of cost.qualifiers) {
        if (!seen.has(q.qualifier_code)) {
          seen.add(q.qualifier_code);
          result.push({
            system: q.qualifier.coding?.[0]?.system ?? "",
            code: q.qualifier_code,
            display: q.qualifier.text ?? q.qualifier.coding?.[0]?.display,
          });
        }
      }
    }
    return result;
  }, [benefitDetail]);

  if (disabled) return null;

  return (
    <FormField
      control={form.control}
      name={`item.${index}.modifier`}
      render={({ field }) => (
        <FormItem>
          <FormLabel>
            Modifier
            {isModifierRequired(benefitDetail) && (
              <span className="-ml-1 text-destructive">*</span>
            )}
          </FormLabel>
          <FormControl>
            <div className="flex flex-col gap-3">
              <Autocomplete
                options={qualifiers.map((q) => ({
                  label: q.display ? `${q.code} – ${q.display}` : q.code,
                  value: q.code,
                }))}
                value={undefined}
                onChange={(code) => {
                  const qualifier = qualifiers.find((q) => q.code === code);
                  if (!qualifier) return;
                  const isImplant =
                    qualifierTypeByCode.get(qualifier.code) === "implant";
                  if (isImplant) {
                    if (linkedImplants.some((i) => i.code === qualifier.code)) {
                      return;
                    }
                    onImplantAdd?.(qualifier);
                    return;
                  }
                  const existing = (field.value ?? []).filter(
                    (c) => qualifierTypeByCode.get(c.code) !== "implant",
                  );
                  if (existing.some((c) => c.code === qualifier.code)) return;
                  form.setValue(
                    `item.${index}.modifier`,
                    [...existing, qualifier],
                    { shouldValidate: true, shouldDirty: true },
                  );
                }}
                disabled={!productCode || isLoading}
                placeholder={
                  !productCode
                    ? "Select a benefit first"
                    : isLoading
                      ? "Loading qualifiers…"
                      : qualifiers.length === 0
                        ? "No qualifiers available"
                        : "Select a modifier"
                }
                noOptionsMessage={
                  !productCode
                    ? "Select a benefit first"
                    : "No qualifiers available"
                }
              />
              <div className="flex flex-wrap gap-2 empty:hidden">
                {(field.value ?? [])
                  .filter(
                    (code) => qualifierTypeByCode.get(code.code) !== "implant",
                  )
                  .map((code) => (
                    <Chip
                      key={code.code}
                      onClose={() => {
                        form.setValue(
                          `item.${index}.modifier`,
                          (field.value ?? []).filter(
                            (c) => c.code !== code.code,
                          ),
                          { shouldValidate: true, shouldDirty: true },
                        );
                      }}
                    >
                      <span className="font-mono">{code.code}</span>
                      {code.display && (
                        <span className="opacity-80"> – {code.display}</span>
                      )}
                    </Chip>
                  ))}
                {linkedImplants.map((implant) => (
                  <Chip
                    key={implant.code}
                    onClose={() => {
                      if (parentSequence == null) return;
                      onImplantRemove?.(parentSequence, implant.code);
                    }}
                  >
                    <span className="font-mono">{implant.code}</span>
                    {implant.display && (
                      <span className="opacity-80"> – {implant.display}</span>
                    )}
                  </Chip>
                ))}
              </div>
            </div>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function CEItemValidationEffects({
  form,
  index,
  planId,
  crossItemErrorsKey = "",
}: {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  index: number;
  planId: string | null;
  crossItemErrorsKey?: string;
}) {
  const productCode = form.watch(`item.${index}.product_or_service`)?.code;
  const quantityValue = form.watch(`item.${index}.quantity.value`);
  const rawModifiers = form.watch(`item.${index}.modifier`);
  const isImplantItem = Boolean(
    form.watch(`item.${index}._implant_parent_sequence`),
  );
  const currentSequence = form.watch(`item.${index}.sequence`);
  const rawAllItems = form.watch("item");

  const modifiers = useMemo(
    () => rawModifiers ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(rawModifiers)],
  );

  const linkedImplantCount = useMemo(() => {
    const allItems = rawAllItems ?? [];
    if (isImplantItem || currentSequence == null) return undefined;
    return countImplantLineItemsForParent(allItems, currentSequence);
  }, [rawAllItems, currentSequence, isImplantItem]);

  const { data: benefitDetail } = useQuery({
    queryKey: ["insurancePlanBenefit", "lookup", planId, productCode],
    queryFn: () =>
      apis.insurancePlanBenefit.lookup({
        insurance_plan: planId!,
        type_code: productCode!,
      }),
    enabled: Boolean(planId && productCode),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const conditionErrors = isImplantItem
      ? []
      : buildBenefitConditionErrors(
          benefitDetail,
          Number(quantityValue),
          modifiers,
          { linkedImplantCount: linkedImplantCount ?? 0 },
        );
    const crossItemErrors = crossItemErrorsKey
      ? crossItemErrorsKey.split(" • ")
      : [];
    const allErrors = [...conditionErrors, ...crossItemErrors];
    const nextError = allErrors.length > 0 ? allErrors.join(" • ") : undefined;
    const currentError = form.getValues(`item.${index}._condition_errors`);

    if (currentError !== nextError) {
      form.setValue(`item.${index}._condition_errors`, nextError, {
        shouldDirty: false,
        shouldValidate: true,
      });
    }
  }, [
    benefitDetail,
    quantityValue,
    modifiers,
    linkedImplantCount,
    isImplantItem,
    crossItemErrorsKey,
    form,
    index,
  ]);

  return null;
}

function AddDiagnosisSection({
  form,
  index,
  disabled = false,
}: {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  index: number;
  /** Locked items sit under `pointer-events-none`: keep the toggle out of keyboard reach too. */
  disabled?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const diagnosisFields = form.watch(`item.${index}.diagnosis`) || [];
  const diagnosisValidation = getCardSectionValidationCounts(
    diagnosisFields,
    getCeDiagnosisCardError,
  );
  const hasSectionError = hasSectionValidationIssue(diagnosisValidation);

  const {
    field: mandatoryDiagnosisField,
    fieldState: mandatoryDiagnosisFieldState,
  } = useController({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: `item.${index}._mandatory_diagnosis_error` as any,
    control: form.control,
  });

  useEffect(() => {
    const nextError = getSectionVirtualErrorMessage(
      diagnosisValidation,
      "diagnosis",
    );
    syncVirtualFormErrorFromForm(
      form,
      `item.${index}._mandatory_diagnosis_error`,
      nextError,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form,
    index,
    diagnosisValidation.requiredMissing,
    diagnosisValidation.incomplete,
    diagnosisFields.length,
  ]);

  const sectionErrorMessage =
    mandatoryDiagnosisFieldState.error?.message ||
    (mandatoryDiagnosisField.value as string | undefined);

  const addNewDiagnosis = () => {
    const currentDiagnoses = form.getValues(`item.${index}.diagnosis`) || [];
    const newDiagnosis = {
      diagnosis_reference: undefined,
      diagnosis_code: undefined,
    };
    form.setValue(
      `item.${index}.diagnosis`,
      [...currentDiagnoses, newDiagnosis],
      { shouldValidate: true, shouldDirty: true },
    );
  };

  const removeDiagnosis = (diagnosisIndex: number) => {
    const currentDiagnoses = form.getValues(`item.${index}.diagnosis`) || [];
    const updatedDiagnoses = currentDiagnoses.filter(
      (_, i) => i !== diagnosisIndex,
    );
    form.setValue(`item.${index}.diagnosis`, updatedDiagnoses, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  return (
    <Collapsible
      open={isExpanded}
      onOpenChange={setIsExpanded}
      disabled={disabled}
      className="flex flex-col gap-3"
    >
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted",
          hasSectionError && sectionErrorBorderClass,
        )}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              isExpanded && "rotate-90",
            )}
          />
          <span className="font-medium">Diagnoses</span>
          {!hasSectionError && diagnosisFields.length > 0 && (
            <Badge variant="secondary">{diagnosisFields.length}</Badge>
          )}
          <SectionValidationBadges counts={diagnosisValidation} />
        </span>
      </CollapsibleTrigger>

      <SectionErrorMessage message={sectionErrorMessage} />

      <CollapsibleContent className="flex flex-col gap-3">
        {diagnosisFields.map((diagnosis, diagnosisIndex) => {
          const cardError = getCeDiagnosisCardError(diagnosis);
          return (
            <Card
              key={diagnosisIndex}
              size="sm"
              className={cn(cardError && cardErrorBorderClass)}
            >
              <CardHeader className="flex-row items-start gap-2">
                <FormField
                  control={form.control}
                  name={`item.${index}.diagnosis.${diagnosisIndex}.diagnosis_code`}
                  render={({ field }) => (
                    <FormItem className="min-w-0 flex-1">
                      <FormLabel>
                        Diagnosis Code
                        <span className="-ml-1 text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <ValuesetSelect
                          system="system-coverage-eligibility-request-item-diagnosis-code"
                          value={field.value}
                          onSelect={(value) => {
                            form.setValue(
                              `item.${index}.diagnosis.${diagnosisIndex}.diagnosis_code`,
                              value,
                              { shouldValidate: true, shouldDirty: true },
                            );
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove diagnosis"
                  onClick={() => removeDiagnosis(diagnosisIndex)}
                >
                  <TrashIcon className="text-destructive" />
                </Button>
              </CardHeader>
              {cardError && <FormCardErrorFooter message={cardError} />}
            </Card>
          );
        })}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={addNewDiagnosis}
        >
          <PlusIcon />
          Add Diagnosis
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}

function AddSupportingInfoSection({
  form,
  index,
  disabled = false,
}: {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  index: number;
  /** Locked items sit under `pointer-events-none`: keep the toggle out of keyboard reach too. */
  disabled?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const supportingInfoFields = form.watch("supporting_info") || [];
  const itemSupportingInfoSequences =
    form.watch(`item.${index}.supporting_info_sequence`) || [];
  const itemSpecificSupportingInfo = supportingInfoFields.filter((info) =>
    itemSupportingInfoSequences.includes(info.sequence),
  );
  const supportingInfoValidation = getCardSectionValidationCounts(
    itemSpecificSupportingInfo,
    getCeSupportingInfoCardError,
  );
  const hasSectionError = hasSectionValidationIssue(supportingInfoValidation);

  const {
    field: mandatorySupportingInfoField,
    fieldState: mandatorySupportingInfoFieldState,
  } = useController({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: `item.${index}._mandatory_supporting_info_error` as any,
    control: form.control,
  });

  useEffect(() => {
    const nextError = getSectionVirtualErrorMessage(
      supportingInfoValidation,
      "supporting information entry",
    );
    syncVirtualFormErrorFromForm(
      form,
      `item.${index}._mandatory_supporting_info_error`,
      nextError,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form,
    index,
    supportingInfoValidation.requiredMissing,
    supportingInfoValidation.incomplete,
    itemSpecificSupportingInfo.length,
  ]);

  const sectionErrorMessage =
    mandatorySupportingInfoFieldState.error?.message ||
    (mandatorySupportingInfoField.value as string | undefined);

  const addNewSupportingInfo = () => {
    const currentSupportingInfo = form.getValues("supporting_info") || [];
    const newSequence =
      Math.max(0, ...currentSupportingInfo.map((s) => s.sequence)) + 1;
    const newSupportingInfo = {
      sequence: newSequence,
      value_string: undefined,
      value_attachment: undefined,
      value_file: undefined,
    };

    form.setValue(
      "supporting_info",
      [...currentSupportingInfo, newSupportingInfo],
      { shouldValidate: true, shouldDirty: true },
    );

    const currentSequences =
      form.getValues(`item.${index}.supporting_info_sequence`) || [];
    form.setValue(
      `item.${index}.supporting_info_sequence`,
      [...currentSequences, newSequence],
      { shouldValidate: true, shouldDirty: true },
    );
  };

  return (
    <Collapsible
      open={isExpanded}
      onOpenChange={setIsExpanded}
      disabled={disabled}
      className="flex flex-col gap-3"
    >
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted",
          hasSectionError && sectionErrorBorderClass,
        )}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              isExpanded && "rotate-90",
            )}
          />
          <span className="font-medium">Supporting Information</span>
          {!hasSectionError && itemSpecificSupportingInfo.length > 0 && (
            <Badge variant="secondary">
              {itemSpecificSupportingInfo.length}
            </Badge>
          )}
          <SectionValidationBadges counts={supportingInfoValidation} />
        </span>
      </CollapsibleTrigger>

      <SectionErrorMessage message={sectionErrorMessage} />

      <CollapsibleContent className="flex flex-col gap-3">
        {itemSpecificSupportingInfo.map((info, infoIndex) => {
          const mainInfoIndex = supportingInfoFields.findIndex(
            (i) => i.sequence === info.sequence,
          );
          const cardError = getCeSupportingInfoCardError(info);
          return (
            <Card
              key={infoIndex}
              size="sm"
              className={cn(cardError && cardErrorBorderClass)}
            >
              <CardHeader className="flex-row items-start gap-2">
                <div className="min-w-0 flex-1">
                  <SupportingInfoFileUpload
                    form={form}
                    mainInfoIndex={mainInfoIndex}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove supporting information"
                  onClick={() => {
                    const currentSupportingInfo =
                      form.getValues("supporting_info") || [];
                    const updatedSupportingInfo = currentSupportingInfo.filter(
                      (_, i) => i !== mainInfoIndex,
                    );
                    form.setValue("supporting_info", updatedSupportingInfo, {
                      shouldValidate: true,
                      shouldDirty: true,
                    });

                    const items = form.getValues("item") || [];
                    items.forEach((item, itemIndex) => {
                      const currentSequences =
                        item.supporting_info_sequence || [];
                      const updatedSequences = currentSequences.filter(
                        (seq) => seq !== info.sequence,
                      );
                      form.setValue(
                        `item.${itemIndex}.supporting_info_sequence`,
                        updatedSequences,
                        { shouldValidate: true, shouldDirty: true },
                      );
                    });
                  }}
                >
                  <TrashIcon className="text-destructive" />
                </Button>
              </CardHeader>
              <CardContent>
                <FormField
                  control={form.control}
                  name={`supporting_info.${mainInfoIndex}.value_string`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Value (Text)</FormLabel>
                      <FormControl>
                        <Textarea
                          value={field.value || ""}
                          onChange={(e) => {
                            form.setValue(
                              `supporting_info.${mainInfoIndex}.value_string`,
                              e.target.value || undefined,
                              { shouldValidate: true, shouldDirty: true },
                            );
                            form.setValue(
                              `supporting_info.${mainInfoIndex}.value_attachment`,
                              undefined,
                              { shouldValidate: true, shouldDirty: true },
                            );
                          }}
                          placeholder="Enter supporting info value"
                          className="min-h-20"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
              {cardError && <FormCardErrorFooter message={cardError} />}
            </Card>
          );
        })}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={addNewSupportingInfo}
        >
          <PlusIcon />
          Add Supporting Information
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}

function SupportingInfoFileUpload({
  form,
  mainInfoIndex,
}: {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  mainInfoIndex: number;
}) {
  const currentFile = form.watch(`supporting_info.${mainInfoIndex}.value_file`);
  const attachment = form.watch(
    `supporting_info.${mainInfoIndex}.value_attachment`,
  );
  const attachmentPreviewUrl =
    attachment?.data && attachment?.content_type
      ? `data:${attachment.content_type};base64,${attachment.data}`
      : undefined;

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isAllowedUploadFile(file)) {
      toast.error(`Unsupported file type. Allowed: ${ALLOWED_UPLOAD_LABEL}.`);
      event.target.value = "";
      return;
    }
    form.setValue(`supporting_info.${mainInfoIndex}.value_file`, file, {
      shouldValidate: true,
      shouldDirty: true,
    });
    form.setValue(`supporting_info.${mainInfoIndex}.value_string`, undefined, {
      shouldValidate: true,
      shouldDirty: true,
    });
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_attachment`,
      undefined,
      { shouldValidate: true, shouldDirty: true },
    );
    event.target.value = "";
  };

  const handleRemoveFile = () => {
    form.setValue(`supporting_info.${mainInfoIndex}.value_file`, undefined, {
      shouldValidate: true,
      shouldDirty: true,
    });
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_attachment`,
      undefined,
      { shouldValidate: true, shouldDirty: true },
    );
  };

  return (
    <FormField
      control={form.control}
      name={`supporting_info.${mainInfoIndex}.value_file`}
      render={() => (
        <FormItem>
          <FormLabel>Value (Attachment)</FormLabel>
          <FormControl>
            <div className="flex flex-col gap-2">
              {currentFile && (
                <div className="flex items-center gap-3 rounded-md border bg-background px-3 py-2 text-sm">
                  {currentFile.type.includes("image") ? (
                    <img
                      src={URL.createObjectURL(currentFile)}
                      alt={currentFile.name}
                      className="size-10 shrink-0 rounded-md border object-cover"
                    />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted">
                      <FileIcon
                        className="size-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{currentFile.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(currentFile.size / 1024).toFixed(2)} KB
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove attachment"
                    onClick={handleRemoveFile}
                  >
                    <XIcon />
                  </Button>
                </div>
              )}

              {!currentFile && attachmentPreviewUrl && (
                <div className="flex items-center gap-3 rounded-md border bg-background px-3 py-2 text-sm">
                  {attachment?.content_type?.includes("image") ? (
                    <img
                      src={attachmentPreviewUrl}
                      alt={attachment?.title || "attachment"}
                      className="size-10 shrink-0 rounded-md border object-cover"
                    />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted">
                      <FileIcon
                        className="size-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <a
                      href={attachmentPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate font-medium text-primary hover:underline"
                    >
                      {attachment?.title || "Attachment"}
                    </a>
                    <p className="text-xs text-muted-foreground">Attachment</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove attachment"
                    onClick={handleRemoveFile}
                  >
                    <XIcon />
                  </Button>
                </div>
              )}

              {!currentFile && !attachmentPreviewUrl && (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="self-start"
                >
                  <label className="cursor-pointer">
                    <PaperclipIcon />
                    Add Attachment
                    <input
                      type="file"
                      className="hidden"
                      onChange={handleFileChange}
                      accept={ALLOWED_UPLOAD_ACCEPT}
                    />
                  </label>
                </Button>
              )}
            </div>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
