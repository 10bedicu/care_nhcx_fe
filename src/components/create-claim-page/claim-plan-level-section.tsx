import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  FileTextIcon,
  LockIcon,
  PaperclipIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  FieldPath,
  UseFormReturn,
  useController,
  useFieldArray,
} from "react-hook-form";
import {
  InsurancePlanQuestionnaireDetail,
  InsurancePlanSupportingInfoRequirement,
} from "@/types/insurance_plan";
import {
  QuestionnaireRequirementStatus,
  buildInitialItems,
  countMissingRequiredItems,
  CLAIM_CONSENT_OBTAINED_STORE_KEY,
  CLAIM_DISCHARGE_DISPOSITION_STORE_KEY,
  CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY,
  getForcedQuestionnaireFhirIds,
  getQuestionnaireRequirementStatus,
  isQuestionnaireRequirementEffectivelyRequired,
} from "./questionnaire-helpers";
import { SectionValidationBadges } from "@/components/common/form-card-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClaimUseChoice } from "@/types/claim";
import { EncounterDischargeDisposition } from "@/types/encounter";
import { CoverageEligibilityRequest } from "@/types/coverage_eligibility";
import { InlineLoading } from "@/components/common/loading-spinner";
import { Input } from "@/components/ui/input";
import { QuestionnaireResponseCard, QuestionnaireRequirementRow } from "./claim-questionnaire-section";
import { apis } from "@/apis";
import {
  ALLOWED_UPLOAD_ACCEPT,
  ALLOWED_UPLOAD_LABEL,
  cn,
  isAllowedUploadFile,
  isDuplicateSupportingInfoAttachment,
  toast,
} from "@/lib/utils";
import { createClaimFormSchema } from "./schema";
import {
  getCardSectionValidationCounts,
  getChecklistValidationCounts,
  getClaimSupportingInfoCardError,
  getSectionVirtualErrorMessage,
  hasSectionValidationIssue,
  mergeValidationCounts,
  syncVirtualFormErrorFromForm,
} from "@/lib/form-card-validation";
import { useGlobalStore } from "@/hooks/use-global-store";
import { z } from "zod";

function reqLabel(req: InsurancePlanSupportingInfoRequirement): string {
  return (
    req.code.text ??
    req.code.coding?.[0]?.display ??
    req.code_code
  );
}

function reqCategoryLabel(req: InsurancePlanSupportingInfoRequirement): string {
  return (
    req.category.text ??
    req.category.coding?.[0]?.display ??
    req.category_code
  );
}

function usePlanId(
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>
): string | null {
  const selectedInsurances = form.watch("insurance");
  const focalPolicy =
    selectedInsurances?.find((i) => i.focal)?.policy ??
    selectedInsurances?.[0]?.policy;

  const { data: planListData } = useQuery({
    queryKey: ["insurancePlan", "list", focalPolicy?.sno],
    queryFn: () =>
      apis.insurancePlan.list({
        identifier_value: "100155-IN2910001986", // FIXME: replace with focalPolicy!.sno
      }),
    enabled: Boolean(focalPolicy?.sno),
    staleTime: 5 * 60 * 1000,
  });

  return planListData?.results?.[0]?.id ?? null;
}

function useCELeftover({
  form,
  planId,
  claimUse,
  coverageEligibilityRequest,
}: {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  planId: string | null;
  claimUse: ClaimUseChoice | undefined;
  coverageEligibilityRequest?: CoverageEligibilityRequest;
}): {
  docCodes: Set<string>;
  questionnaireIds: Set<string>;
} | null {
  const items = form.watch("item") ?? [];

  const itemProductCodes = useMemo(() => {
    const codes: string[] = [];
    const seen = new Set<string>();
    for (const it of items) {
      const c = it.product_or_service?.code;
      if (!c || seen.has(c)) continue;
      seen.add(c);
      codes.push(c);
    }
    return codes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((i) => i.product_or_service?.code).join(",")]);

  const isCEMode =
    claimUse === "preauthorization" && !!coverageEligibilityRequest;

  const benefitQueries = useQueries({
    queries: itemProductCodes.map((code) => ({
      queryKey: ["insurancePlanBenefit", "lookup", planId, code],
      queryFn: () =>
        apis.insurancePlanBenefit.lookup({
          insurance_plan: planId!,
          type_code: code,
        }),
      enabled: Boolean(isCEMode && planId && code),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const benefitsFingerprint = benefitQueries
    .map((q) => q.dataUpdatedAt)
    .join(",");

  return useMemo(() => {
    if (!isCEMode || !coverageEligibilityRequest) return null;

    const procedures = (
      coverageEligibilityRequest.latest_response?.insurances ?? []
    ).flatMap((ins) => ins.items ?? []);

    const allCEDocCodes = new Set<string>();
    const allCEQIds = new Set<string>();
    for (const p of procedures) {
      for (const d of p.required_documents ?? []) {
        allCEDocCodes.add(d.code);
      }
      for (const q of p.required_questionnaires ?? []) {
        allCEQIds.add(q.id);
      }
    }

    const matchedDocCodes = new Set<string>();
    const matchedQIds = new Set<string>();

    for (let i = 0; i < itemProductCodes.length; i++) {
      const code = itemProductCodes[i];
      const benefit = benefitQueries[i]?.data;
      if (!benefit) continue;
      const procedure = procedures.find((p) => p.code === code);
      if (!procedure) continue;

      const ipbDocCodes = new Set(
        benefit.supporting_info_requirements
          .filter((r) => !r.documentation_url)
          .map((r) => r.code_code)
      );
      for (const d of procedure.required_documents ?? []) {
        if (ipbDocCodes.has(d.code)) matchedDocCodes.add(d.code);
      }

      // Per the schema: CE `required_questionnaires[].id` matches IPB
      // requirement `questionnaire.fhir_id`.
      const ipbQFhirIds = new Set<string>();
      for (const r of benefit.supporting_info_requirements) {
        if (!r.documentation_url) continue;
        const fhir = r.questionnaire?.fhir_id;
        if (fhir) ipbQFhirIds.add(fhir);
      }
      for (const q of procedure.required_questionnaires ?? []) {
        if (ipbQFhirIds.has(q.id)) matchedQIds.add(q.id);
      }
    }

    const docCodes = new Set<string>();
    for (const c of allCEDocCodes) {
      if (!matchedDocCodes.has(c)) docCodes.add(c);
    }
    const questionnaireIds = new Set<string>();
    for (const id of allCEQIds) {
      if (!matchedQIds.has(id)) questionnaireIds.add(id);
    }
    return { docCodes, questionnaireIds };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isCEMode,
    coverageEligibilityRequest,
    itemProductCodes,
    benefitsFingerprint,
  ]);
}

function PlanLevelDocCard({
  mainInfoIndex,
  form,
  requirement,
  onRemove,
  locked,
}: {
  mainInfoIndex: number;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  requirement: InsurancePlanSupportingInfoRequirement | undefined;
  onRemove: () => void;
  locked?: boolean;
}) {
  const label = requirement
    ? reqLabel(requirement)
    : ((
        form.watch(
          `supporting_info.${mainInfoIndex}.code` as FieldPath<
            z.infer<typeof createClaimFormSchema>
          >,
        ) as { display?: string } | undefined
      )?.display ?? "Document");

  const categoryLabel = requirement ? reqCategoryLabel(requirement) : "";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentFile = form.watch(
    `supporting_info.${mainInfoIndex}.value_file` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
  ) as File | undefined;

  const valueString = form.watch(
    `supporting_info.${mainInfoIndex}.value_string` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
  ) as string | undefined;

  const valueAttachment = form.watch(
    `supporting_info.${mainInfoIndex}.value_attachment` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
  ) as string | undefined;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedUploadFile(file)) {
      toast.error(`Unsupported file type. Allowed: ${ALLOWED_UPLOAD_LABEL}.`);
      e.target.value = "";
      return;
    }
    const supportingInfo =
      (form.getValues("supporting_info") as {
        value_file?: File;
        value_attachment?: { title?: string };
      }[]) ?? [];
    if (isDuplicateSupportingInfoAttachment(supportingInfo, file, mainInfoIndex)) {
      toast.error("This attachment has already been added to another document.");
      e.target.value = "";
      return;
    }
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_file` as FieldPath<
        z.infer<typeof createClaimFormSchema>
      >,
      file as never,
    );
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_string` as FieldPath<
        z.infer<typeof createClaimFormSchema>
      >,
      undefined as never,
    );
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_attachment` as FieldPath<
        z.infer<typeof createClaimFormSchema>
      >,
      undefined as never,
    );
    e.target.value = "";
  };

  const clearFile = () => {
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_file` as FieldPath<
        z.infer<typeof createClaimFormSchema>
      >,
      undefined as never,
    );
    form.setValue(
      `supporting_info.${mainInfoIndex}.value_attachment` as FieldPath<
        z.infer<typeof createClaimFormSchema>
      >,
      undefined as never,
    );
  };

  const hasFile = !!(currentFile || valueAttachment);

  return (
    <Card size="sm" className={cn(locked && "opacity-90")}>
      <fieldset
        disabled={locked}
        className={cn(
          "m-0 min-w-0 border-0 p-0",
          locked && "pointer-events-none",
        )}
      >
        <CardHeader>
          <CardTitle className="min-w-0 self-center wrap-anywhere">
            {label}
          </CardTitle>
          {categoryLabel && (
            <CardDescription className="text-xs">
              {categoryLabel}
            </CardDescription>
          )}
          <CardAction>
            {locked ? (
              <Badge variant="secondary">
                <LockIcon aria-hidden="true" />
                From previous claim
              </Badge>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove document"
                onClick={onRemove}
              >
                <TrashIcon className="text-destructive" />
              </Button>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Input
            placeholder="Enter a comment…"
            value={valueString ?? ""}
            disabled={hasFile}
            onChange={(e) => {
              form.setValue(
                `supporting_info.${mainInfoIndex}.value_string` as FieldPath<
                  z.infer<typeof createClaimFormSchema>
                >,
                (e.target.value || undefined) as never,
              );
              if (e.target.value) {
                form.setValue(
                  `supporting_info.${mainInfoIndex}.value_file` as FieldPath<
                    z.infer<typeof createClaimFormSchema>
                  >,
                  undefined as never,
                );
                form.setValue(
                  `supporting_info.${mainInfoIndex}.value_attachment` as FieldPath<
                    z.infer<typeof createClaimFormSchema>
                  >,
                  undefined as never,
                );
              }
            }}
          />

          {!valueString && (
            <>
              {hasFile ? (
                <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                  <FileTextIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {currentFile?.name ?? "File attached"}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove"
                    onClick={clearFile}
                  >
                    <XIcon />
                  </Button>
                </div>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={handleFileChange}
                    accept={ALLOWED_UPLOAD_ACCEPT}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <PaperclipIcon />
                    Attach file
                  </Button>
                </>
              )}
            </>
          )}
        </CardContent>
      </fieldset>
    </Card>
  );
}

function DocStatusRow({
  req,
  status,
  onAdd,
}: {
  req: InsurancePlanSupportingInfoRequirement;
  status: "satisfied" | "incomplete" | "missing";
  onAdd: (req: InsurancePlanSupportingInfoRequirement) => void;
}) {
  const isRequired = req.is_required;
  const label = reqLabel(req);
  const catLabel = reqCategoryLabel(req);

  return (
    <div className="flex min-h-13 items-center justify-between gap-3 px-3 py-2 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        {status === "satisfied" ? (
          <CheckCircle2Icon
            aria-hidden="true"
            className="size-4 shrink-0 text-green-600"
          />
        ) : (
          <AlertCircleIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              isRequired ? "text-destructive" : "text-blue-600",
            )}
          />
        )}
        <span className="truncate">
          {label}{" "}
          <span className="text-xs text-muted-foreground">({catLabel})</span>
        </span>
      </div>
      {status === "missing" && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onAdd(req);
          }}
        >
          <PlusIcon />
          Add
        </Button>
      )}
      {status === "incomplete" && (
        <Badge
          variant={isRequired ? "destructive" : "secondary"}
          className="shrink-0"
        >
          Upload required
        </Badge>
      )}
    </div>
  );
}

export function PlanLevelSupportingInfoSection({
  form,
  coverageEligibilityRequest,
  claimUse,
  isResubmit,
}: {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  coverageEligibilityRequest?: CoverageEligibilityRequest;
  claimUse: ClaimUseChoice | undefined;
  isResubmit?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const didAutoExpandRef = useRef(false);
  const planId = usePlanId(form);
  const ceLeftover = useCELeftover({
    form,
    planId,
    claimUse,
    coverageEligibilityRequest,
  });

  const { data: extensions, isLoading: isExtensionsLoading } = useQuery({
    queryKey: ["insurancePlan", "extensions", planId],
    queryFn: () => apis.insurancePlan.extensions(planId!),
    enabled: Boolean(planId),
    staleTime: 5 * 60 * 1000,
  });

  const allRequirements = useMemo(() => {
    const all = extensions?.supporting_info_requirements ?? [];
    const filtered = all.filter((req) => !req.documentation_url);
    const seen = new Set<string>();
    const deduped = filtered.filter((req) => {
      const key = `${req.category_code}:${req.code_code}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!ceLeftover) return deduped;
    // Plan-level docs = required IPB plan-extension reqs ∪ (optional ∩ CE leftover)
    return deduped.filter(
      (r) => r.is_required || ceLeftover.docCodes.has(r.code_code),
    );
  }, [extensions, ceLeftover]);

  const requiredReqs = useMemo(
    () => allRequirements.filter((r) => r.is_required),
    [allRequirements],
  );
  const optionalReqs = useMemo(
    () => allRequirements.filter((r) => !r.is_required),
    [allRequirements],
  );

  const {
    fields: siFields,
    append: appendSI,
    remove: removeSI,
  } = useFieldArray({ name: "supporting_info", control: form.control });

  const supportingInfoWatch = form.watch("supporting_info");
  const allSI = supportingInfoWatch ?? [];

  const planLevelEntries = useMemo(
    () =>
      (supportingInfoWatch ?? []).filter(
        (info) => info._is_plan_level === true,
      ),
    [supportingInfoWatch],
  );

  useEffect(() => {
    if (planLevelEntries.length > 0 && !didAutoExpandRef.current) {
      didAutoExpandRef.current = true;
      setIsExpanded(true);
    }
  }, [planLevelEntries.length]);

  const getDocStatus = (
    req: InsurancePlanSupportingInfoRequirement,
  ): "satisfied" | "incomplete" | "missing" => {
    const match = planLevelEntries.find(
      (info) =>
        info.category?.code === req.category_code &&
        info.code?.code === req.code_code,
    );
    if (!match) return "missing";
    const hasValue =
      match.value_string || match.value_attachment || match.value_file;
    return hasValue ? "satisfied" : "incomplete";
  };

  const requiredStatuses = requiredReqs.map((req) => ({
    req,
    status: getDocStatus(req),
  }));
  const optionalStatuses = optionalReqs.map((req) => ({
    req,
    status: getDocStatus(req),
  }));

  const checklistDocValidation = getChecklistValidationCounts([
    ...requiredStatuses.map(({ status }) => ({ status, isRequired: true })),
    ...optionalStatuses.map(({ status }) => ({ status, isRequired: false })),
  ]);
  const manualPlanDocEntries = planLevelEntries.filter(
    (info) =>
      !allRequirements.some(
        (req) =>
          req.category_code === info.category?.code &&
          req.code_code === info.code?.code,
      ),
  );
  const manualPlanDocValidation = getCardSectionValidationCounts(
    manualPlanDocEntries,
    getClaimSupportingInfoCardError,
  );
  const planDocValidation = mergeValidationCounts(
    checklistDocValidation,
    manualPlanDocValidation,
  );
  const showValidationIssue = hasSectionValidationIssue(planDocValidation);

  const { field: errorField, fieldState: errorFieldState } = useController({
    name: "_mandatory_plan_docs_error" as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  useEffect(() => {
    const nextError = getSectionVirtualErrorMessage(
      planDocValidation,
      "plan-level document",
    );
    syncVirtualFormErrorFromForm(form, "_mandatory_plan_docs_error", nextError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form,
    planDocValidation.requiredMissing,
    planDocValidation.incomplete,
    requiredReqs.length,
  ]);

  const addDocForReq = (req: InsurancePlanSupportingInfoRequirement) => {
    const alreadyAdded = planLevelEntries.some(
      (info) =>
        info.category?.code === req.category_code &&
        info.code?.code === req.code_code,
    );
    if (alreadyAdded) return;

    const currentQRSeqs = (form.getValues("questionnaire_responses") ?? []).map(
      (qr) => qr.sequence,
    );
    const nextSeq =
      Math.max(0, ...siFields.map((f) => f.sequence), ...currentQRSeqs) + 1;
    appendSI({
      sequence: nextSeq,
      category: {
        system: req.category.coding?.[0]?.system ?? "",
        code: req.category_code,
        display: req.category.text ?? req.category.coding?.[0]?.display,
      },
      code: {
        system: req.code.coding?.[0]?.system ?? "",
        code: req.code_code,
        display: req.code.text ?? req.code.coding?.[0]?.display,
      },
      timing: undefined,
      value_string: undefined,
      value_attachment: undefined,
      _is_plan_level: true,
    });
    if (!isExpanded) setIsExpanded(true);
  };

  const removeDocEntry = (infoSequence: number) => {
    const idx = siFields.findIndex(
      (f) => (f as unknown as { sequence: number }).sequence === infoSequence,
    );
    if (idx !== -1) removeSI(idx);
  };

  if (!planId) return null;
  if (!isExtensionsLoading && extensions && allRequirements.length === 0)
    return null;

  return (
    <Collapsible asChild open={isExpanded} onOpenChange={setIsExpanded}>
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">
            <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 text-left">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span>Plan-Level Supporting Information</span>
                {!showValidationIssue && planLevelEntries.length > 0 && (
                  <Badge variant="secondary">
                    {planLevelEntries.length} added
                  </Badge>
                )}
                <SectionValidationBadges
                  counts={planDocValidation}
                  requiredLabel={(count) =>
                    `${count} doc${count > 1 ? "s" : ""} required`
                  }
                />
              </span>
              <span className="flex shrink-0 items-center gap-2 font-normal">
                {isExtensionsLoading && (
                  <InlineLoading label="Loading requirements…" />
                )}
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    "size-5 text-muted-foreground transition-transform group-hover:text-foreground",
                    isExpanded && "rotate-180",
                  )}
                />
              </span>
            </CollapsibleTrigger>
          </h3>
          {(errorFieldState.error?.message || errorField.value) && (
            <p className="text-sm text-destructive">
              {errorFieldState.error?.message || (errorField.value as string)}
            </p>
          )}
        </div>

        <CollapsibleContent className="flex flex-col gap-4">
          {requiredStatuses.length > 0 && (
            <Card size="sm">
              <CardContent className="flex flex-col gap-2 pt-4">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Required Documents
                </p>
                <div className="divide-y divide-border rounded-md border">
                  {requiredStatuses.map(({ req, status }) => (
                    <DocStatusRow
                      key={req.id}
                      req={req}
                      status={status}
                      onAdd={addDocForReq}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {optionalStatuses.length > 0 && (
            <Card size="sm">
              <CardContent className="flex flex-col gap-2 pt-4">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Optional Documents
                </p>
                <div className="divide-y divide-border rounded-md border">
                  {optionalStatuses.map(({ req, status }) => (
                    <DocStatusRow
                      key={req.id}
                      req={req}
                      status={status}
                      onAdd={addDocForReq}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {planLevelEntries.length > 0 && (
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Added Documents
              </p>
              {planLevelEntries.map((entry) => {
                const mainInfoIndex = allSI.findIndex(
                  (i) => i.sequence === entry.sequence,
                );
                const matchingReq = allRequirements.find(
                  (req) =>
                    req.category_code === entry.category?.code &&
                    req.code_code === entry.code?.code,
                );
                return (
                  <PlanLevelDocCard
                    key={entry.sequence}
                    mainInfoIndex={mainInfoIndex}
                    form={form}
                    requirement={matchingReq}
                    onRemove={() => removeDocEntry(entry.sequence)}
                    locked={entry._locked === true && !isResubmit}
                  />
                );
              })}
            </div>
          )}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

export function PlanLevelQuestionnairesSection({
  form,
  coverageEligibilityRequest,
  claimUse,
  isResubmit,
}: {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  coverageEligibilityRequest?: CoverageEligibilityRequest;
  claimUse: ClaimUseChoice | undefined;
  isResubmit?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const didAutoExpandRef = useRef(false);
  const { getStore } = useGlobalStore();
  const encounterId = getStore<string>("encounterId") ?? "";
  const consentObtained = getStore<boolean | undefined>(
    CLAIM_CONSENT_OBTAINED_STORE_KEY,
  );
  const dischargeDisposition = getStore<
    EncounterDischargeDisposition | undefined
  >(CLAIM_DISCHARGE_DISPOSITION_STORE_KEY);
  const totalExceedsWallet = getStore<boolean | undefined>(
    CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY,
  );
  const forcedQuestionnaireFhirIds = useMemo(
    () =>
      getForcedQuestionnaireFhirIds(
        claimUse,
        consentObtained,
        dischargeDisposition,
        totalExceedsWallet,
      ),
    [claimUse, consentObtained, dischargeDisposition, totalExceedsWallet],
  );
  const planId = usePlanId(form);
  const ceLeftover = useCELeftover({
    form,
    planId,
    claimUse,
    coverageEligibilityRequest,
  });

  const { data: extensions, isLoading: isExtensionsLoading } = useQuery({
    queryKey: ["insurancePlan", "extensions", planId],
    queryFn: () => apis.insurancePlan.extensions(planId!),
    enabled: Boolean(planId),
    staleTime: 5 * 60 * 1000,
  });

  const isReqEffectivelyRequired = useCallback(
    (req: InsurancePlanSupportingInfoRequirement) =>
      isQuestionnaireRequirementEffectivelyRequired(
        req,
        forcedQuestionnaireFhirIds,
      ),
    [forcedQuestionnaireFhirIds],
  );

  const questionnaireReqs = useMemo(() => {
    const all = extensions?.supporting_info_requirements ?? [];
    const filtered = all.filter((req) => !!req.documentation_url);
    const seen = new Set<string>();
    const deduped = filtered.filter((req) => {
      const key = req.questionnaire?.fhir_id ?? req.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!ceLeftover) return deduped;
    return deduped.filter((r) => {
      if (isReqEffectivelyRequired(r)) return true;
      const fhir = r.questionnaire?.fhir_id;
      if (!fhir) return false;
      return ceLeftover.questionnaireIds.has(fhir);
    });
  }, [extensions, ceLeftover, isReqEffectivelyRequired]);

  const requiredReqs = useMemo(
    () => questionnaireReqs.filter((r) => isReqEffectivelyRequired(r)),
    [questionnaireReqs, isReqEffectivelyRequired],
  );
  const optionalReqs = useMemo(
    () => questionnaireReqs.filter((r) => !isReqEffectivelyRequired(r)),
    [questionnaireReqs, isReqEffectivelyRequired],
  );

  const questionnaireIdsToFetch = useMemo(() => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const req of questionnaireReqs) {
      const id = req.questionnaire?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }, [questionnaireReqs]);

  const detailQueries = useQueries({
    queries: questionnaireIdsToFetch.map((id) => ({
      queryKey: ["insurancePlanQuestionnaire", id],
      queryFn: () => apis.insurancePlanQuestionnaire.get(id),
      enabled: Boolean(id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const allDetailsLoaded = detailQueries.every((q) => !q.isLoading);

  const loadedDetails = useMemo(
    () =>
      detailQueries
        .map((q) => q.data)
        .filter(Boolean) as InsurancePlanQuestionnaireDetail[],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detailQueries.map((q) => q.dataUpdatedAt).join(",")],
  );

  const detailById = useMemo(() => {
    const map = new Map<string, InsurancePlanQuestionnaireDetail>();
    for (const detail of loadedDetails) {
      map.set(detail.id, detail);
    }
    return map;
  }, [loadedDetails]);

  const getDetailForReq = (
    req: InsurancePlanSupportingInfoRequirement,
  ): InsurancePlanQuestionnaireDetail | undefined => {
    if (!req.questionnaire?.id) return undefined;
    return detailById.get(req.questionnaire.id);
  };

  const watchedQuestionnaireResponses = form.watch("questionnaire_responses");
  const watchedQR = watchedQuestionnaireResponses ?? [];

  const getQStatus = (
    req: InsurancePlanSupportingInfoRequirement,
  ): QuestionnaireRequirementStatus =>
    getQuestionnaireRequirementStatus(getDetailForReq(req), watchedQR);

  const qrValidationKey = watchedQR
    .map((qr) => {
      const detail = loadedDetails.find((d) => d.full_url === qr.questionnaire);
      if (!detail) return `${qr.questionnaire}:?`;
      return `${qr.questionnaire}:${countMissingRequiredItems(detail.items, qr.item ?? [])}`;
    })
    .join("|");

  const requiredStatuses = useMemo(
    () => requiredReqs.map((req) => ({ req, status: getQStatus(req) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requiredReqs, qrValidationKey, detailById],
  );
  const optionalStatuses = useMemo(
    () => optionalReqs.map((req) => ({ req, status: getQStatus(req) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [optionalReqs, qrValidationKey, detailById],
  );

  const questionnaireValidation = getChecklistValidationCounts([
    ...requiredStatuses.map(({ status }) => ({ status, isRequired: true })),
    ...optionalStatuses.map(({ status }) => ({ status, isRequired: false })),
  ]);

  const { field: errorField, fieldState: errorFieldState } = useController({
    name: "_mandatory_plan_questionnaires_error" as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  useEffect(() => {
    const nextError = getSectionVirtualErrorMessage(
      questionnaireValidation,
      "plan-level questionnaire",
    );
    syncVirtualFormErrorFromForm(
      form,
      "_mandatory_plan_questionnaires_error",
      nextError,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form,
    questionnaireValidation.requiredMissing,
    questionnaireValidation.incomplete,
    requiredReqs.length,
  ]);

  const showValidationIssue = hasSectionValidationIssue(
    questionnaireValidation,
  );

  const addQuestionnaireForReq = (
    req: InsurancePlanSupportingInfoRequirement,
  ) => {
    const detail = getDetailForReq(req);
    if (!detail) return;
    const currentQR = form.getValues("questionnaire_responses") ?? [];
    if (currentQR.find((r) => r.questionnaire === detail.full_url)) return;

    const currentSISeqs = (form.getValues("supporting_info") ?? []).map(
      (s) => s.sequence,
    );
    const newSequence =
      Math.max(0, ...currentSISeqs, ...currentQR.map((qr) => qr.sequence)) + 1;

    form.setValue(
      "questionnaire_responses",
      [
        ...currentQR,
        {
          sequence: newSequence,
          questionnaire: detail.full_url,
          category: {
            system:
              "https://nrces.in/ndhm/fhir/r4/CodeSystem/ndhm-supportinginfo-category",
            code: "INF",
            display:
              "Additional info related to claim ( conveying additional situation and condition information.)",
          },
          code: {
            system:
              "https://nrces.in/ndhm/fhir/r4/ValueSet/ndhm-supportinginfo-code",
            code: "ODN",
            display: "Other document",
          },
          item: buildInitialItems(detail.items),
        },
      ],
      { shouldDirty: true },
    );
    if (!isExpanded) setIsExpanded(true);
  };

  const removeQuestionnaire = (questionnaireUrl: string) => {
    form.setValue(
      "questionnaire_responses",
      (form.getValues("questionnaire_responses") ?? []).filter(
        (r) => r.questionnaire !== questionnaireUrl,
      ),
      { shouldDirty: true },
    );
  };

  const planQREntries = useMemo(() => {
    const planDetailUrls = new Set(
      [...detailById.values()].map((d) => d.full_url),
    );
    return (watchedQuestionnaireResponses ?? []).filter((qr) =>
      planDetailUrls.has(qr.questionnaire),
    );
  }, [watchedQuestionnaireResponses, detailById]);

  useEffect(() => {
    if (planQREntries.length > 0 && !didAutoExpandRef.current) {
      didAutoExpandRef.current = true;
      setIsExpanded(true);
    }
  }, [planQREntries.length]);

  if (!planId) return null;
  if (!isExtensionsLoading && extensions && questionnaireReqs.length === 0)
    return null;

  const isLoadingDetails =
    isExtensionsLoading || (questionnaireReqs.length > 0 && !allDetailsLoaded);

  return (
    <Collapsible asChild open={isExpanded} onOpenChange={setIsExpanded}>
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">
            <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 text-left">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span>Plan-Level Questionnaires</span>
                {!showValidationIssue && planQREntries.length > 0 && (
                  <Badge variant="secondary">
                    {planQREntries.length} added
                  </Badge>
                )}
                <SectionValidationBadges counts={questionnaireValidation} />
              </span>
              <span className="flex shrink-0 items-center gap-2 font-normal">
                {isLoadingDetails && (
                  <InlineLoading label="Loading questionnaires…" />
                )}
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    "size-5 text-muted-foreground transition-transform group-hover:text-foreground",
                    isExpanded && "rotate-180",
                  )}
                />
              </span>
            </CollapsibleTrigger>
          </h3>
          {(errorFieldState.error?.message || errorField.value) && (
            <p className="text-sm text-destructive">
              {errorFieldState.error?.message || (errorField.value as string)}
            </p>
          )}
        </div>

        <CollapsibleContent className="flex flex-col gap-4">
          {requiredStatuses.length > 0 && (
            <Card size="sm">
              <CardContent className="flex flex-col gap-2 pt-4">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Required Questionnaires
                </p>
                <div className="divide-y divide-border rounded-md border">
                  {requiredStatuses.map(({ req, status }) => (
                    <QuestionnaireRequirementRow
                      key={req.id}
                      label={req.questionnaire?.title ?? reqLabel(req)}
                      status={status}
                      isRequired
                      isLoading={!getDetailForReq(req)}
                      onAdd={() => addQuestionnaireForReq(req)}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {optionalStatuses.length > 0 && (
            <Card size="sm">
              <CardContent className="flex flex-col gap-2 pt-4">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Optional Questionnaires
                </p>
                <div className="divide-y divide-border rounded-md border">
                  {optionalStatuses.map(({ req, status }) => (
                    <QuestionnaireRequirementRow
                      key={req.id}
                      label={req.questionnaire?.title ?? reqLabel(req)}
                      status={status}
                      isRequired={false}
                      isLoading={!getDetailForReq(req)}
                      onAdd={() => addQuestionnaireForReq(req)}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {planQREntries.length > 0 && (
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Added Questionnaires
              </p>
              {planQREntries.map((qr) => {
                const qrIndex = watchedQR.findIndex(
                  (r) => r.questionnaire === qr.questionnaire,
                );
                const detail = loadedDetails.find(
                  (d) => d.full_url === qr.questionnaire,
                );
                if (qrIndex === -1 || !detail) return null;
                return (
                  <QuestionnaireResponseCard
                    key={qr.questionnaire}
                    qrIdx={qrIndex}
                    detail={detail}
                    form={form}
                    encounterId={encounterId}
                    onRemove={() => removeQuestionnaire(qr.questionnaire)}
                    locked={qr._locked === true && !isResubmit}
                  />
                );
              })}
            </div>
          )}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
