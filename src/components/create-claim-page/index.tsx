import { Alert, AlertDescription } from "@/components/ui/alert";
import { CLAIM_USE_CHOICES, Claim, ClaimUseChoice } from "@/types/claim";
import { CoverageEligibilityRequest } from "@/types/coverage_eligibility";
import { Condition, ConditionCategory } from "@/types/condition";
import {
  DEFAULT_ITEM_CATEGORY,
  DEFAULT_PROGRAM_CODE,
  DEFAULT_RELATED_RELATIONSHIP,
  DEFAULT_SUPPORTING_INFO_CATEGORY,
  DEFAULT_SUPPORTING_INFO_CODE,
  applyEncounterPrefill,
  buildEncounterCareTeam,
  buildEncounterDiagnoses,
  chargeItemHasCoding,
  encounterServicedPeriod,
  mergeDiagnosesWithEncounter,
  mergeServicedPeriod,
  parsePositiveNumber,
} from "@/lib/prefill";
import { normalizeImplantItemsFromPrefill } from "@/lib/benefit-item-validation";
import { FC, useEffect, useMemo, useRef, useState } from "react";
import {
  PlanLevelQuestionnairesSection,
  PlanLevelSupportingInfoSection,
} from "./claim-plan-level-section";
import { useForm, useFormState, useWatch } from "react-hook-form";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  HrefLink,
  encounterClaimsPath,
  useNavigate,
  useQueryParams,
} from "@/lib/router";

import {
  AlertCircleIcon,
  ArrowLeftIcon,
  ChevronDownIcon,
  WalletIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
} from "@/components/ui/button-group";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChargeItem, ChargeItemStatus } from "@/types/charge_item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ClaimAccidentSection } from "./claim-accident-section";
import { ClaimInsuranceSection } from "./claim-insurance-section";
import { ClaimFileTemplatesPanel } from "./claim-file-templates-panel";
import { ClaimItemSection } from "./claim-item-section";
import { ClaimOtherSection } from "./claim-other-section";
import { ClaimRelatedSection } from "./claim-related-section";
import { Encounter, EncounterClass } from "@/types/encounter";
import { FileUploadModel } from "@/types/file_upload";
import { Form } from "@/components/ui/form";
import { GlobalStoreProvider, useGlobalStore } from "@/hooks/use-global-store";
import { RootFormStateSubscription } from "@/components/common/root-form-state-subscription";
import { InsurancePlanDetailsPanel } from "../insurance-plan-details-panel";
import PayerQueryBanner from "@/components/common/payer-query-banner";
import { FormPrefillSkeleton } from "@/components/common/form-prefill-skeleton";
import { PmjayBiometricVerificationGate } from "@/components/common/pmjay-biometric-verification-gate";
import { NhcxScope } from "@/components/nhcx-scope";
import { apis } from "@/apis";
import { cn, readInlineAttachment } from "@/lib/utils";
import {
  clearResubmitIntent,
  hasResubmitIntent,
} from "@/lib/resubmit-intent";
import { createClaimFormSchema } from "./schema";
import {
  DISCHARGE_SENT_MESSAGE,
  deriveClaimOutcome,
  getFamilyWallet,
  isDischargeRequest,
} from "@/components/nhcx-encounter-tab/flow";
import {
  CLAIM_DISCHARGE_DISPOSITION_STORE_KEY,
  CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY,
  PATIENT_PAYMENT_CONSENT_QUESTIONNAIRE,
  hasConsentQuestionnaireResponse,
  questionnaireResponseMatchesFhirId,
} from "./questionnaire-helpers";
import { LamaDamaFlowController } from "./lama-dama-flow-controller";
import { toast } from "sonner";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

function parseUseQueryParam(value: unknown): ClaimUseChoice | null {
  if (typeof value !== "string") return null;
  const lower = value.toLowerCase();
  const match = CLAIM_USE_CHOICES.find((choice) => choice === lower);
  return match ?? null;
}

function parseStringParam(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

type ClaimFormValues = z.infer<typeof createClaimFormSchema>;

function ClaimEncounterStoreSync({
  encounter,
}: {
  encounter: Encounter | undefined;
}) {
  const { setStore } = useGlobalStore();

  useEffect(() => {
    setStore(
      CLAIM_DISCHARGE_DISPOSITION_STORE_KEY,
      encounter?.hospitalization?.discharge_disposition,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounter?.hospitalization?.discharge_disposition]);

  return null;
}

function ClaimWalletStoreSync({
  totalExceedsWallet,
}: {
  totalExceedsWallet: boolean;
}) {
  const { setStore } = useGlobalStore();

  useEffect(() => {
    setStore(CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY, totalExceedsWallet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalExceedsWallet]);

  return null;
}

function claimProviderUsernameMap(claim: Claim): Map<string, string> {
  return new Map(
    (claim.care_team ?? [])
      .filter((member) => member.provider?.id && member.provider?.username)
      .map((member) => [member.provider.id, member.provider.username] as const),
  );
}

function mapClaimInsurance(
  insurance: Claim["insurance"],
): ClaimFormValues["insurance"] {
  const mapped = (insurance || []).map((ins, idx) => ({
    sequence:
      typeof ins.sequence === "number" && ins.sequence > 0 ? ins.sequence : idx + 1,
    focal: !!ins.focal,
    policy: ins.policy,
  }));
  if (mapped.length > 0 && !mapped.some((i) => i.focal)) {
    mapped[0].focal = true;
  }
  return mapped;
}

function mapClaimSupportingInfo(
  claim: Claim,
): ClaimFormValues["supporting_info"] {
  const itemInfoSeqs = new Set(
    (claim.item || []).flatMap((it) => it.information_sequence || []),
  );
  return (claim.supporting_info || []).map((s) => ({
    sequence: s.sequence,
    category: s.category,
    code: s.code,
    timing: s.timing,
    value_string: s.value_string,
    value_attachment: s.value_attachment,
    value_resource: s.value_resource,
    _is_plan_level: !itemInfoSeqs.has(s.sequence),
    _locked: true,
  }));
}

function mapClaimItems(
  claim: Claim,
  encounterPeriod?: ReturnType<typeof encounterServicedPeriod>,
): ClaimFormValues["item"] {
  const items = (claim.item || []).map((it) => ({
    sequence: it.sequence,
    care_team_sequence: it.care_team_sequence || [],
    diagnosis_sequence: it.diagnosis_sequence || [],
    procedure_sequence: it.procedure_sequence || [],
    information_sequence: it.information_sequence || [],
    category: it.category,
    product_or_service: it.product_or_service,
    charge_items: (it.charge_items ?? []).map((ci) => ci.id),
    modifier: it.modifier ?? [],
    program_code:
      it.program_code && it.program_code.length > 0
        ? it.program_code
        : [DEFAULT_PROGRAM_CODE],
    serviced_period: mergeServicedPeriod(it.serviced_period, encounterPeriod),
    quantity: it.quantity,
    unit_price: 0,
    factor: it.factor,
  }));
  return normalizeImplantItemsFromPrefill(items);
}

function mapClaimToFormValues(
  claim: Claim,
  current: ClaimFormValues,
  lockedUse: ClaimUseChoice | null,
  relatedClaimId?: string,
  encounterPeriod?: ReturnType<typeof encounterServicedPeriod>,
  encounter?: Encounter | null,
  encounterDiagnoses?: Condition[],
): ClaimFormValues {
  const baseValues: ClaimFormValues = {
    facility: current.facility,
    patient: current.patient,
    encounter: current.encounter,
    use: lockedUse ?? claim.use,
    status: "active",
    priority: claim.priority,
    type: claim.type,
    billable_period: claim.billable_period,
    related: (current.related || []).map((r) =>
      r.claim === relatedClaimId
        ? {
            ...r,
            relationship: r.relationship ?? DEFAULT_RELATED_RELATIONSHIP,
            reference: r.reference || claim.latest_response?.pre_auth_ref || "",
          }
        : r,
    ),
    care_team:
      (claim.care_team || []).map((m) => ({
        sequence: m.sequence,
        provider: m.provider?.id,
        responsible: m.responsible ?? false,
        role: m.role,
      })) || [],
    supporting_info: mapClaimSupportingInfo(claim),
    procedure: (claim.procedure || []).map((p) => ({
      sequence: p.sequence,
      type: p.type || [],
      date: p.date,
      procedure_reference: undefined,
      procedure_code: p.procedure_code,
    })),
    diagnosis: (claim.diagnosis || []).map((d) => ({
      sequence: d.sequence,
      type: d.type || [],
      diagnosis_reference: undefined,
      diagnosis_code: d.diagnosis_code,
      on_admission: d.on_admission,
    })),
    insurance: mapClaimInsurance(claim.insurance),
    item: mapClaimItems(claim, encounterPeriod),
    accident: claim.accident ?? undefined,
    payment: undefined,
    questionnaire_responses: (claim.questionnaire_responses ?? []).map(
      (qr) => ({
        sequence: qr.sequence,
        questionnaire: qr.questionnaire,
        category: qr.category,
        code: qr.code,
        item: qr.item,
        _locked: true,
      }),
    ),
  };

  return applyEncounterPrefill(
    baseValues,
    encounter,
    encounterDiagnoses ?? [],
    { providerUsernameById: claimProviderUsernameMap(claim) },
  );
}

const CYCLIC_TREATMENT_CATEGORY = {
  system: "https://nrces.in/ndhm/fhir/r4/CodeSystem/ndhm-supportinginfo-code",
  code: "CD",
  display: "Clinical document",
};

const CYCLIC_TREATMENT_CODE = {
  system: "https://payer.pmjay.nha.gov.in",
  code: "TD",
  display: "Treatment detail",
};

function addCycleEncounterSupportingInfo(
  values: ClaimFormValues,
  cycleEncounters: Encounter[],
  consentCreatedByEncounter: Map<string, string>,
): ClaimFormValues {
  const existing = values.supporting_info ?? [];

  const staleCyclicSequences = new Set(
    existing.filter((s) => s._cyclic).map((s) => s.sequence),
  );
  const withoutCyclic = existing.filter((s) => !s._cyclic);

  if (cycleEncounters.length === 0) {
    if (staleCyclicSequences.size === 0) {
      return values;
    }
    return {
      ...values,
      supporting_info: withoutCyclic,
      item: (values.item ?? []).map((item) => ({
        ...item,
        information_sequence: (item.information_sequence ?? []).filter(
          (seq) => !staleCyclicSequences.has(seq),
        ),
      })),
    };
  }

  const cycleCount = cycleEncounters.length;

  const shift = cycleCount;
  const remapSeq = (seq: number) => seq + shift;

  const additions = cycleEncounters.map((encounter, idx) => {
    const period = encounterServicedPeriod(encounter);
    const consentCreated = consentCreatedByEncounter.get(encounter.id);
    const start = consentCreated ?? period?.start;
    return {
      sequence: idx + 1,
      category: CYCLIC_TREATMENT_CATEGORY,
      code: CYCLIC_TREATMENT_CODE,
      timing: start || period?.end ? { start, end: period?.end } : undefined,
      value_resource: {
        resource_type: "encounter",
        resource_id: encounter.id,
      },
      _is_plan_level: false,
      _locked: true,
      _cyclic: true,
    };
  });

  const cyclicSequences = additions.map((a) => a.sequence);

  const shiftedSupportingInfo = withoutCyclic.map((s) => ({
    ...s,
    sequence: remapSeq(s.sequence),
  }));

  const shiftedQuestionnaireResponses = (
    values.questionnaire_responses ?? []
  ).map((qr) => ({
    ...qr,
    sequence: remapSeq(qr.sequence),
  }));

  const items = (values.item ?? []).map((item) => {
    const remappedInfo = (item.information_sequence ?? [])
      .filter((seq) => !staleCyclicSequences.has(seq))
      .map(remapSeq);
    return {
      ...item,
      information_sequence: [...cyclicSequences, ...remappedInfo],
      quantity: { ...item.quantity, value: cycleCount },
      _lock_quantity: true,
    };
  });

  return {
    ...values,
    supporting_info: [...additions, ...shiftedSupportingInfo],
    questionnaire_responses: shiftedQuestionnaireResponses,
    item: items,
  };
}

function buildCePrefillValues(
  coverageEligibilityRequest: CoverageEligibilityRequest,
  current: ClaimFormValues,
  lockedUse: ClaimUseChoice | null,
  encounterPeriod?: ReturnType<typeof encounterServicedPeriod>,
  encounter?: Encounter | null,
  encounterDiagnoses?: Condition[],
): ClaimFormValues {
  const ceItems = coverageEligibilityRequest.item ?? [];
  const ceSupportingInfo = coverageEligibilityRequest.supporting_info ?? [];
  const ceInsurance = coverageEligibilityRequest.insurance ?? [];

  const ceExtraDiagnoses = ceItems.flatMap((it) =>
    (it.diagnosis ?? []).map((d) => ({
      diagnosis_code: d.diagnosis_code,
    })),
  );

  const ceDiagnosis = mergeDiagnosesWithEncounter([], [], ceExtraDiagnoses);

  const supportingInfo: ClaimFormValues["supporting_info"] = ceSupportingInfo
    .filter((s) => s.value_string || s.value_attachment)
    .map((s) => ({
      sequence: s.sequence,
      category: DEFAULT_SUPPORTING_INFO_CATEGORY,
      code: DEFAULT_SUPPORTING_INFO_CODE,
      timing: undefined,
      value_string: s.value_string,
      value_attachment: s.value_attachment,
      _is_plan_level: false,
    }));
  const validSiSeqs = new Set(supportingInfo.map((s) => s.sequence));

  const items: ClaimFormValues["item"] = ceItems.map((it, idx) => {
    const infoSeqs = (it.supporting_info_sequence ?? []).filter((s) =>
      validSiSeqs.has(s),
    );
    return {
      sequence: idx + 1,
      care_team_sequence: [],
      diagnosis_sequence: [],
      procedure_sequence: [],
      information_sequence: infoSeqs,
      category: it.category ?? DEFAULT_ITEM_CATEGORY,
      product_or_service: it.product_or_service,
      charge_items: (it.charge_items ?? []).map((ci) => ci.id),
      modifier: it.modifier ?? [],
      program_code: [DEFAULT_PROGRAM_CODE],
      serviced_period: encounterPeriod,
      quantity: {
        value: it.quantity?.value > 0 ? it.quantity.value : 1,
        unit: it.quantity?.unit,
      },
      unit_price: 0,
      factor: undefined,
    };
  });

  return applyEncounterPrefill(
    {
      ...current,
      status: "active",
      use: lockedUse ?? current.use,
      priority: current.priority ?? "normal",
      related: current.related ?? [],
      care_team: [],
      procedure: [],
      diagnosis: ceDiagnosis,
      supporting_info: supportingInfo,
      insurance: mapClaimInsurance(ceInsurance),
      item: normalizeImplantItemsFromPrefill(items),
      questionnaire_responses: [],
    },
    encounter,
    encounterDiagnoses ?? [],
  );
}

function overlayClaimOnCePrefill(
  ceValues: ClaimFormValues,
  claim: Claim,
  relatedClaimId?: string,
  encounter?: Encounter | null,
  encounterDiagnoses?: Condition[],
): ClaimFormValues {
  const claimItemsByCode = new Map(
    (claim.item ?? [])
      .filter((it) => it.product_or_service?.code)
      .map((it) => [it.product_or_service.code, it] as const),
  );

  const mergedItems = ceValues.item.map((ceItem) => {
    const code = ceItem.product_or_service?.code;
    const claimItem = code ? claimItemsByCode.get(code) : undefined;
    if (!claimItem) return ceItem;

    return {
      ...ceItem,
      care_team_sequence:
        claimItem.care_team_sequence?.length > 0
          ? claimItem.care_team_sequence
          : ceItem.care_team_sequence,
      diagnosis_sequence:
        claimItem.diagnosis_sequence?.length > 0
          ? claimItem.diagnosis_sequence
          : ceItem.diagnosis_sequence,
      procedure_sequence: claimItem.procedure_sequence || [],
      information_sequence:
        claimItem.information_sequence?.length > 0
          ? claimItem.information_sequence
          : ceItem.information_sequence,
      category: claimItem.category ?? ceItem.category,
      charge_items: (claimItem.charge_items ?? []).map((ci) => ci.id),
      modifier: claimItem.modifier ?? [],
      program_code:
        claimItem.program_code && claimItem.program_code.length > 0
          ? claimItem.program_code
          : ceItem.program_code,
      serviced_period: mergeServicedPeriod(
        claimItem.serviced_period,
        ceItem.serviced_period,
      ),
      quantity: claimItem.quantity ?? ceItem.quantity,
      unit_price: 0,
      factor: claimItem.factor,
    };
  });

  const normalizedItems = normalizeImplantItemsFromPrefill(mergedItems);
  const mergedItemInfoSeqs = new Set(
    normalizedItems.flatMap((it) => it.information_sequence ?? []),
  );
  // prune orphaned supporting info entries that are no longer referenced by any item, unless they are plan-level
  const supportingInfo = mapClaimSupportingInfo(claim).filter(
    (s) => s._is_plan_level === true || mergedItemInfoSeqs.has(s.sequence),
  );

  return applyEncounterPrefill(
    {
      ...ceValues,
      priority: claim.priority,
      type: claim.type,
      billable_period: claim.billable_period,
      care_team:
        (claim.care_team || []).map((member) => ({
          sequence: member.sequence,
          provider: member.provider?.id,
          responsible: member.responsible ?? false,
          role: member.role,
        })) || [],
      diagnosis: (claim.diagnosis || []).map((entry) => ({
        sequence: entry.sequence,
        type: entry.type || [],
        diagnosis_reference: undefined,
        diagnosis_code: entry.diagnosis_code,
        on_admission: entry.on_admission,
      })),
      procedure: (claim.procedure || []).map((p) => ({
        sequence: p.sequence,
        type: p.type || [],
        date: p.date,
        procedure_reference: undefined,
        procedure_code: p.procedure_code,
      })),
      supporting_info: supportingInfo,
      accident: claim.accident ?? undefined,
      questionnaire_responses: (claim.questionnaire_responses ?? []).map(
        (qr) => ({
          sequence: qr.sequence,
          questionnaire: qr.questionnaire,
          category: qr.category,
          code: qr.code,
          item: qr.item,
          _locked: true,
        }),
      ),
      related: (ceValues.related || []).map((r) =>
        r.claim === relatedClaimId
          ? {
              ...r,
              relationship: r.relationship ?? DEFAULT_RELATED_RELATIONSHIP,
              reference:
                r.reference || claim.latest_response?.pre_auth_ref || "",
            }
          : r,
      ),
      item: normalizedItems,
    },
    encounter,
    encounterDiagnoses ?? [],
    { providerUsernameById: claimProviderUsernameMap(claim) },
  );
}

export type CreateClaimPageProps = {
  facilityId: string;
  patientId: string;
  encounterId: string;
};

const CreateClaimPage: FC<CreateClaimPageProps> = ({
  facilityId,
  patientId,
  encounterId,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [queryParams] = useQueryParams();

  const lockedUse = useMemo(
    () => parseUseQueryParam(queryParams?.use),
    [queryParams?.use],
  );

  const coverageEligibilityId = useMemo(
    () => parseStringParam(queryParams?.coverage_eligibility),
    [queryParams?.coverage_eligibility],
  );

  const relatedClaimId = useMemo(
    () => parseStringParam(queryParams?.related),
    [queryParams?.related],
  );

  const prefilledClaimId = useMemo(
    () => parseStringParam(queryParams?.claim),
    [queryParams?.claim],
  );

  const isGuidedFlow = !!(coverageEligibilityId || prefilledClaimId);

  const form = useForm<z.infer<typeof createClaimFormSchema>>({
    resolver: zodResolver(createClaimFormSchema),
    mode: "onChange",
    defaultValues: {
      facility: facilityId,
      patient: patientId,
      encounter: encounterId,
      status: "active",
      priority: "normal",
      use: lockedUse ?? undefined,
    },
  });

  const { isDirty } = useFormState({ control: form.control });
  const [hasBulkPrefill, setHasBulkPrefill] = useState(false);
  const [submitMode, setSubmitMode] = useState<"submit" | "resubmit">("submit");
  const [submitMenuOpen, setSubmitMenuOpen] = useState(false);
  const isUnchangedPrefill = hasBulkPrefill && !isDirty;

  useEffect(() => {
    if (relatedClaimId) {
      const existingRelated = form.getValues("related") || [];
      if (!existingRelated.find((r) => r.claim === relatedClaimId)) {
        form.setValue(
          "related",
          [
            {
              claim: relatedClaimId,
              relationship: DEFAULT_RELATED_RELATIONSHIP,
              reference: "",
            },
            ...existingRelated,
          ],
          { shouldDirty: false },
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const insuranceSelection = useWatch({
    control: form.control,
    name: "insurance",
  });

  const watchedQuestionnaireResponses = useWatch({
    control: form.control,
    name: "questionnaire_responses",
  });

  const consentQuestionnairePresent = useMemo(
    () =>
      hasConsentQuestionnaireResponse(
        watchedQuestionnaireResponses,
        lockedUse ?? undefined,
      ),
    [watchedQuestionnaireResponses, lockedUse],
  );

  const { data: prefilledClaim, isFetched: prefilledClaimFetched } = useQuery({
    queryKey: ["claim", prefilledClaimId],
    queryFn: () => apis.claim.get(prefilledClaimId as string),
    enabled: !!prefilledClaimId,
  });

  const { data: relatedClaim } = useQuery({
    queryKey: ["claim", "related", relatedClaimId],
    queryFn: () => apis.claim.get(relatedClaimId as string),
    enabled: !!relatedClaimId,
  });

  const { data: cycleConsents, isFetched: cycleConsentsFetched } = useQuery({
    queryKey: ["claim-consents", "by-claim", prefilledClaimId],
    queryFn: () =>
      apis.claimConsent.list({ claim: prefilledClaimId as string }),
    enabled: !!prefilledClaimId && lockedUse === "claim",
  });


  const cycleEncounterIds = useMemo(() => {
    const consents = cycleConsents?.results ?? [];
    const cycleByEncounter = new Map<string, number>();
    for (const consent of consents) {
      if (!consent.encounter || consent.cycle == null || consent.cycle <= 0) {
        continue;
      }
      if (!cycleByEncounter.has(consent.encounter)) {
        cycleByEncounter.set(consent.encounter, consent.cycle);
      }
    }
    return [...cycleByEncounter.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id);
  }, [cycleConsents]);

  const cycleConsentCreatedByEncounter = useMemo(() => {
    const consents = cycleConsents?.results ?? [];
    const map = new Map<string, string>();
    for (const consent of consents) {
      if (!consent.encounter || consent.cycle == null || consent.cycle <= 0) {
        continue;
      }
      if (!map.has(consent.encounter) && consent.created_date) {
        map.set(consent.encounter, consent.created_date);
      }
    }
    return map;
  }, [cycleConsents]);

  const cycleEncounterQueries = useQueries({
    queries: cycleEncounterIds.map((id) => ({
      queryKey: ["encounter", facilityId, id],
      queryFn: () => apis.encounter.get(facilityId, id),
      enabled: !!facilityId && !!id,
      staleTime: 60 * 1000,
    })),
  });

  const cycleEncountersFetched = cycleEncounterQueries.every(
    (q) => q.isFetched || q.isError,
  );
  const cycleEncounters = useMemo(
    () =>
      cycleEncounterQueries
        .map((q) => q.data)
        .filter((e): e is Encounter => !!e),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cycleEncounterQueries.map((q) => q.data?.id).join(",")],
  );

  const { data: coverageEligibilityRequest } = useQuery({
    queryKey: ["coverage-eligibility-request", coverageEligibilityId],
    queryFn: () =>
      apis.coverageEligibilityRequest.get(coverageEligibilityId as string),
    enabled: !!coverageEligibilityId,
  });

  const { data: ceValidation } = useQuery({
    queryKey: [
      "coverage-eligibility-request",
      "latest",
      "validation",
      encounterId,
    ],
    queryFn: () =>
      apis.coverageEligibilityRequest.latest({
        encounter: encounterId,
        purpose: "validation",
      }),
    enabled: !!encounterId,
    staleTime: 5 * 60 * 1000,
  });

  const didPrefillEncounterRef = useRef(false);
  const didPrefillGuidedRef = useRef(false);
  const [prefillNonce, setPrefillNonce] = useState(0);

  const { data: encounterDiagnoses, isFetched: encounterDiagnosesFetched } =
    useQuery({
      queryKey: ["encounter-diagnoses", patientId, encounterId],
      queryFn: async (): Promise<Condition[]> => {
        const res = await apis.diagnosis.list(patientId, {
          encounter: encounterId,
          category: [ConditionCategory.encounter_diagnosis],
          ordering: "-created_date",
        });
        return res.results || [];
      },
      enabled: !!patientId && !!encounterId,
      staleTime: 60 * 1000,
    });

  const { data: encounterFiles, isFetched: encounterFilesFetched } = useQuery({
    queryKey: ["encounter-files", encounterId],
    queryFn: async (): Promise<FileUploadModel[]> => {
      const res = await apis.file.list({
        file_type: "encounter",
        associating_id: encounterId,
        ordering: "-created_date",
      });
      return (res.results || []).filter((file) => !!file.id);
    },
    enabled: !!encounterId && !isGuidedFlow,
    staleTime: 60 * 1000,
  });

  const { data: encounterChargeItems, isFetched: encounterChargeItemsFetched } =
    useQuery({
      queryKey: ["encounter-charge-items", facilityId, encounterId],
      queryFn: async (): Promise<ChargeItem[]> => {
        const accountRes = await apis.account.list(facilityId, {
          encounter: encounterId,
        });
        const account = accountRes.results?.[0];

        const res = account
          ? await apis.charge_item.list(facilityId, {
              account: account.id,
              ordering: "-created_date",
            })
          : await apis.charge_item.list(facilityId, {
              encounter: encounterId,
              ordering: "-created_date",
            });

        return (res.results || []).filter(
          (item) =>
            item.status !== ChargeItemStatus.paid &&
            item.status !== ChargeItemStatus.entered_in_error &&
            item.status !== ChargeItemStatus.aborted &&
            item.status !== ChargeItemStatus.not_billable,
        );
      },
      enabled: !!facilityId && !!encounterId,
      staleTime: 60 * 1000,
    });

  const { data: encounter, isFetched: encounterFetched } = useQuery({
    queryKey: ["encounter", facilityId, encounterId],
    queryFn: () => apis.encounter.get(facilityId, encounterId),
    enabled: !!facilityId && !!encounterId,
    staleTime: 60 * 1000,
  });

  const { data: encounterAccount } = useQuery({
    queryKey: ["encounter-account", facilityId, encounterId],
    queryFn: async () => {
      const res = await apis.account.list(facilityId, {
        encounter: encounterId,
      });
      return res.results?.[0] ?? null;
    },
    enabled: !!facilityId && !!encounterId,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (!encounter) {
      return;
    }

    switch (encounter.encounter_class) {
      case EncounterClass.inpatient:
        form.setValue(
          "type",
          {
            code: "737481003",
            system: "http://snomed.info/sct",
            display: "Inpatient care management",
          },
          { shouldDirty: false },
        );
        break;
      case EncounterClass.outpatient:
        form.setValue(
          "type",
          {
            code: "737492002",
            system: "http://snomed.info/sct",
            display: "Outpatient care management",
          },
          { shouldDirty: false },
        );
        break;
      case EncounterClass.observation:
        form.setValue(
          "type",
          {
            code: "737492002",
            system: "http://snomed.info/sct",
            display: "Outpatient care management",
          },
          { shouldDirty: false },
        );
        break;
      case EncounterClass.emergency:
        form.setValue(
          "type",
          {
            code: "737481003",
            system: "http://snomed.info/sct",
            display: "Inpatient care management",
          },
          { shouldDirty: false },
        );
        break;
      case EncounterClass.virtual:
        form.setValue(
          "type",
          {
            code: "713603004",
            system: "http://snomed.info/sct",
            display: "Advance care planning",
          },
          { shouldDirty: false },
        );
        break;
      case EncounterClass.home:
        form.setValue(
          "type",
          {
            code: "60689008",
            system: "http://snomed.info/sct",
            display: "Home care of patient",
          },
          { shouldDirty: false },
        );
        break;
      default:
        form.setValue(
          "type",
          {
            code: "737850002",
            system: "http://snomed.info/sct",
            display: "Outpatient care management",
          },
          { shouldDirty: false },
        );
        break;
    }
  }, [encounter, form]);

  useEffect(() => {
    if (isGuidedFlow) return;
    if (didPrefillEncounterRef.current) return;
    if (
      !encounterDiagnosesFetched ||
      !encounterFilesFetched ||
      !encounterChargeItemsFetched ||
      !encounterFetched
    ) {
      return;
    }

    const existingDiagnosis = form.getValues("diagnosis") || [];
    const existingSupportingInfo = form.getValues("supporting_info") || [];
    const existingCareTeam = form.getValues("care_team") || [];
    const existingItems = form.getValues("item") || [];
    if (
      existingDiagnosis.length > 0 ||
      existingSupportingInfo.length > 0 ||
      existingCareTeam.length > 0 ||
      existingItems.length > 0
    ) {
      didPrefillEncounterRef.current = true;
      return;
    }

    didPrefillEncounterRef.current = true;

    const diagnosis = buildEncounterDiagnoses(encounterDiagnoses || []);
    const diagnosisSequences = diagnosis.map((d) => d.sequence);

    const supportingInfo = (encounterFiles || []).map((file, idx) => ({
      sequence: idx + 1,
      category: DEFAULT_SUPPORTING_INFO_CATEGORY,
      code: DEFAULT_SUPPORTING_INFO_CODE,
      timing: undefined,
      value_string: undefined,
      value_resource: {
        resource_type: "file",
        resource_id: file.id as string,
      },
      _is_plan_level: false,
    }));
    const informationSequences = supportingInfo.map((info) => info.sequence);

    const care_team = buildEncounterCareTeam(encounter);
    const careTeamSequences = care_team.map((m) => m.sequence);

    const codedChargeItems = (encounterChargeItems || []).filter(
      chargeItemHasCoding,
    );

    const encounterPeriod = encounterServicedPeriod(encounter);

    const emptyItemTemplate = {
      care_team_sequence: [...careTeamSequences],
      procedure_sequence: [] as number[],
      category: DEFAULT_ITEM_CATEGORY,
      program_code: [DEFAULT_PROGRAM_CODE] as z.infer<
        typeof createClaimFormSchema
      >["item"][number]["program_code"],
      serviced_period: encounterPeriod,
      factor: undefined,
    };

    const current = form.getValues();
    form.reset(
      {
        ...current,
        diagnosis,
        supporting_info: supportingInfo,
        care_team,
        item:
          codedChargeItems.length > 0
            ? codedChargeItems.map((ci, idx) => ({
                ...emptyItemTemplate,
                sequence: idx + 1,
                product_or_service: {
                  system: ci.code.system,
                  code: ci.code.code,
                  display: ci.code.display,
                },
                charge_items: [ci.id],
                modifier: [],
                diagnosis_sequence: [...diagnosisSequences],
                information_sequence: [...informationSequences],
                quantity: {
                  value: parsePositiveNumber(ci.quantity, 1),
                },
                unit_price: 0,
              }))
            : current.item,
      },
      { keepDefaultValues: false },
    );
    if (
      diagnosis.length > 0 ||
      supportingInfo.length > 0 ||
      care_team.length > 0 ||
      codedChargeItems.length > 0
    ) {
      setHasBulkPrefill(true);
    }
    setPrefillNonce((n) => n + 1);
  }, [
    isGuidedFlow,
    encounter,
    encounterChargeItems,
    encounterChargeItemsFetched,
    encounterDiagnoses,
    encounterDiagnosesFetched,
    encounterFetched,
    encounterFiles,
    encounterFilesFetched,
    form,
  ]);

  useEffect(() => {
    if (!isGuidedFlow) return;
    if (didPrefillGuidedRef.current) return;
    if (!encounterFetched || !encounterDiagnosesFetched) return;

    const current = form.getValues();
    const effectiveUse = lockedUse ?? current.use;
    const encounterPeriod = encounterServicedPeriod(encounter);
    const encounterDiagnosisList = encounterDiagnoses ?? [];

    if (effectiveUse === "claim") {
      if (!prefilledClaimId) return;
      if (!prefilledClaimFetched) return;
      if (!prefilledClaim) return;
      if (!cycleConsentsFetched) return;
      if (!cycleEncountersFetched) return;

      didPrefillGuidedRef.current = true;
      form.reset(
        addCycleEncounterSupportingInfo(
          mapClaimToFormValues(
            prefilledClaim,
            current,
            lockedUse,
            relatedClaimId,
            encounterPeriod,
            encounter,
            encounterDiagnosisList,
          ),
          cycleEncounters,
          cycleConsentCreatedByEncounter,
        ),
        { keepDefaultValues: false },
      );
      setHasBulkPrefill(true);
      setPrefillNonce((n) => n + 1);
      return;
    }

    if (effectiveUse === "preauthorization") {
      if (!coverageEligibilityRequest) return;
      if (prefilledClaimId && !prefilledClaimFetched) return;

      didPrefillGuidedRef.current = true;

      const ceValues = buildCePrefillValues(
        coverageEligibilityRequest,
        current,
        lockedUse,
        encounterPeriod,
        encounter,
        encounterDiagnosisList,
      );
      const finalValues =
        prefilledClaim && prefilledClaimId
          ? overlayClaimOnCePrefill(
              ceValues,
              prefilledClaim,
              relatedClaimId,
              encounter,
              encounterDiagnosisList,
            )
          : ceValues;

      form.reset(finalValues, { keepDefaultValues: false });
      setHasBulkPrefill(true);
      setPrefillNonce((n) => n + 1);
    }
  }, [
    isGuidedFlow,
    lockedUse,
    coverageEligibilityRequest,
    prefilledClaim,
    prefilledClaimId,
    prefilledClaimFetched,
    encounter,
    encounterDiagnoses,
    encounterDiagnosesFetched,
    encounterFetched,
    form,
    relatedClaimId,
    cycleConsents,
    cycleConsentsFetched,
    cycleConsentCreatedByEncounter,
    cycleEncounters,
    cycleEncountersFetched,
  ]);

  const validationBalance = useMemo(() => {
    const wallet = getFamilyWallet(ceValidation?.latest_response?.insurances);
    if (!wallet) return null;
    return wallet.remaining >= 0 ? wallet.remaining : 0;
  }, [ceValidation]);

  const watchedItemsForTotal = useWatch({
    control: form.control,
    name: "item",
  });

  const totalClaimAmount = useMemo(() => {
    return (watchedItemsForTotal ?? []).reduce((sum, item) => {
      if (item._is_disabled) return sum;
      const unitPrice = item.unit_price || 0;
      return sum + unitPrice * (item.quantity?.value || 1) * (item.factor || 1);
    }, 0);
  }, [watchedItemsForTotal]);

  const totalExceedsWallet =
    validationBalance !== null && totalClaimAmount > validationBalance;

  const paymentConsentProvided = useMemo(
    () =>
      (watchedQuestionnaireResponses ?? []).some((qr) =>
        questionnaireResponseMatchesFhirId(
          qr.questionnaire,
          PATIENT_PAYMENT_CONSENT_QUESTIONNAIRE,
        ),
      ),
    [watchedQuestionnaireResponses],
  );

  useEffect(() => {
    if (!totalExceedsWallet || paymentConsentProvided) {
      form.setValue("_total_amount_cap_error", undefined, {
        shouldDirty: false,
        shouldValidate: true,
      });
      return;
    }
    form.setValue(
      "_total_amount_cap_error",
      `₹${(totalClaimAmount - (validationBalance ?? 0)).toFixed(2)} exceeds the wallet balance and will be collected as copay from the patient. Inform the patient and capture consent to proceed.`,
      { shouldDirty: false, shouldValidate: true },
    );
  }, [
    totalExceedsWallet,
    paymentConsentProvided,
    totalClaimAmount,
    validationBalance,
    form,
  ]);

  const { mutate: submitClaim, isPending: submitClaimIsPending } = useMutation({
    mutationFn: ({ id, resubmit }: { id: string; resubmit?: boolean }) =>
      apis.claim.submit(id, { resubmit }),
    onSuccess: (submitted) => {
      toast.success(
        isDischargeRequest(submitted)
          ? DISCHARGE_SENT_MESSAGE
          : "Claim submitted successfully",
      );
      clearResubmitIntent(encounterId);
      navigate(
        `/facility/${facilityId}/patient/${patientId}/encounter/${encounterId}/claims`,
      );
    },
    onError: (error) => {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to submit claim",
      );
    },
  });

  const { mutate: createClaim, isPending: createClaimIsPending } = useMutation({
    mutationFn: apis.claim.create,
    onSuccess: (data) => {
      form.reset();
      toast.success("Claim created successfully");
      submitClaim({
        id: data.id,
        resubmit: canManuallyResubmit && submitMode === "resubmit",
      });
      queryClient.invalidateQueries({ queryKey: ["claims", encounterId] });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to create claim",
      );
    },
  });

  async function onSubmit(values: z.infer<typeof createClaimFormSchema>) {
    if (isUnchangedPrefill) {
      toast.error(
        "No changes noted. Please update the form before submitting.",
      );
      return;
    }

    try {
      const updatedValues = { ...values };

      if (updatedValues.supporting_info?.length) {
        for (let i = 0; i < updatedValues.supporting_info.length; i++) {
          const info = updatedValues.supporting_info[i];

          if (info.value_file && !info.value_attachment) {
            try {
              updatedValues.supporting_info[i].value_attachment =
                await readInlineAttachment(info.value_file);

              delete updatedValues.supporting_info[i].value_file;
            } catch (error) {
              console.error("Error reading attachment:", error);
              throw new Error(
                error instanceof Error
                  ? error.message
                  : `Failed to read file: ${info.value_file?.name}`,
              );
            }
          }
        }
      }

      if (updatedValues.questionnaire_responses?.length) {
        const maxSupportingInfoSeq = Math.max(
          0,
          ...(updatedValues.supporting_info ?? []).map((s) => s.sequence),
        );
        const seqMap = new Map<number, number>();
        updatedValues.questionnaire_responses =
          updatedValues.questionnaire_responses.map((qr, idx) => {
            const newSeq = maxSupportingInfoSeq + idx + 1;
            seqMap.set(qr.sequence, newSeq);
            return { ...qr, sequence: newSeq };
          });

        if (seqMap.size > 0 && updatedValues.item) {
          updatedValues.item = updatedValues.item.map((item) => ({
            ...item,
            information_sequence: item.information_sequence.map(
              (seq) => seqMap.get(seq) ?? seq,
            ),
          }));
        }
      }

      if (updatedValues.supporting_info) {
        updatedValues.supporting_info.forEach((info) => {
          delete (info as Record<string, unknown>)._is_plan_level;
        });
      }

      if (updatedValues.item) {
        const implantProductCodes = new Set(
          updatedValues.item
            .filter((it) => it._implant_parent_sequence != null)
            .map((it) => it._implant_code ?? it.product_or_service?.code)
            .filter((code): code is string => Boolean(code)),
        );
        updatedValues.item = updatedValues.item.map((item) => {
          const rest = { ...item };
          for (const key of [
            "_implant_parent_sequence",
            "_implant_code",
            "_is_disabled",
            "_is_duplicate",
            "_mandatory_docs_error",
            "_mandatory_questionnaires_error",
            "_mandatory_care_team_error",
            "_mandatory_diagnosis_error",
            "_mandatory_charge_items_error",
            "_mandatory_procedure_error",
            "_mandatory_supporting_info_error",
            "_amount_cap_error",
            "_condition_errors",
          ] as const) {
            delete (rest as Record<string, unknown>)[key];
          }
          return {
            ...rest,
            modifier: (rest.modifier ?? []).filter(
              (m) => !implantProductCodes.has(m.code),
            ),
          };
        });
      }

      if (encounterAccount?.id) {
        updatedValues.account = encounterAccount.id;
      }

      createClaim(updatedValues);
    } catch (error) {
      console.error("Error in onSubmit:", error);
    }
  }

  // A queried discharge is answered from this form too, but the answer still
  // relates to the pre-authorisation, so the query is read off the discharge.
  const queriedClaim =
    prefilledClaim && isDischargeRequest(prefilledClaim)
      ? prefilledClaim
      : relatedClaimId
        ? relatedClaim
        : undefined;
  const relatedClaimResponse = queriedClaim?.latest_response;
  const showPayerQuery =
    !!queriedClaim && deriveClaimOutcome(queriedClaim) === "queried";
  const payerQueryContext: "preauthorization" | "claim" =
    queriedClaim?.use === "claim" ? "claim" : "preauthorization";

  const formUse = form.watch("use");

  const lockApprovedItems = useMemo(() => {
    if (submitMode !== "submit") return false;
    if (formUse !== "preauthorization") return false;
    if (!prefilledClaim) return false;
    const outcome = deriveClaimOutcome(prefilledClaim);
    return outcome === "approved" || outcome === "partially-approved";
  }, [submitMode, formUse, prefilledClaim]);

  const canManuallyResubmit = !!relatedClaim && relatedClaim.use === formUse;

  useEffect(() => {
    if (canManuallyResubmit && hasResubmitIntent(encounterId)) {
      setSubmitMode("resubmit");
    }
  }, [canManuallyResubmit, encounterId]);

  const isResubmit = canManuallyResubmit && submitMode === "resubmit";

  const isFormPrefillLoading = useMemo(() => {
    if (hasBulkPrefill) {
      return false;
    }

    if (!encounterFetched) {
      return true;
    }

    if (isGuidedFlow) {
      const effectiveUse = lockedUse ?? formUse;
      const waitingDiagnoses =
        !!patientId && !!encounterId && !encounterDiagnosesFetched;

      if (effectiveUse === "claim") {
        return (
          waitingDiagnoses ||
          (!!prefilledClaimId &&
            (!prefilledClaimFetched ||
              !prefilledClaim ||
              !cycleConsentsFetched ||
              !cycleEncountersFetched))
        );
      }

      if (coverageEligibilityId && !coverageEligibilityRequest) {
        return true;
      }

      if (prefilledClaimId && !prefilledClaimFetched) {
        return true;
      }

      return waitingDiagnoses || !!coverageEligibilityId;
    }

    const waitingDiagnoses =
      !!patientId && !!encounterId && !encounterDiagnosesFetched;
    const waitingFiles = !!encounterId && !encounterFilesFetched;
    const waitingChargeItems =
      !!facilityId && !!encounterId && !encounterChargeItemsFetched;

    return waitingDiagnoses || waitingFiles || waitingChargeItems;
  }, [
    coverageEligibilityId,
    coverageEligibilityRequest,
    encounterChargeItemsFetched,
    encounterDiagnosesFetched,
    encounterFetched,
    encounterFilesFetched,
    encounterId,
    facilityId,
    formUse,
    hasBulkPrefill,
    isGuidedFlow,
    lockedUse,
    patientId,
    prefilledClaim,
    prefilledClaimFetched,
    prefilledClaimId,
    cycleConsentsFetched,
    cycleEncountersFetched,
  ]);

  const isSubmitting = createClaimIsPending || submitClaimIsPending;

  return (
    <NhcxScope>
      <GlobalStoreProvider
        initialStore={{
          encounterId,
          patientId,
          facilityId,
        }}
      >
        <div className="flex flex-col gap-6 py-4">
          <ClaimEncounterStoreSync encounter={encounter} />
          <ClaimWalletStoreSync totalExceedsWallet={totalExceedsWallet} />
          <LamaDamaFlowController
            form={form}
            encounter={encounter}
            prefilledClaim={prefilledClaim}
            lockedUse={lockedUse}
            isFormReady={!isFormPrefillLoading}
            onLm100ModeApplied={() => setPrefillNonce((n) => n + 1)}
          />
          <PmjayBiometricVerificationGate
            encounterId={encounterId}
            patientId={patientId}
            insurance={insuranceSelection || []}
            process={lockedUse === "claim" ? "Discharge" : "Preauth"}
            consentQuestionnairePresent={consentQuestionnairePresent}
            prefillReady={!isFormPrefillLoading}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-2xl leading-tight font-bold">
                {lockedUse === "preauthorization"
                  ? "Submit Pre-Authorization"
                  : lockedUse === "claim"
                    ? "Submit Claim"
                    : "Create Claim"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {lockedUse === "preauthorization"
                  ? "Request pre-authorisation from the payer for the planned procedures."
                  : lockedUse === "claim"
                    ? "Submit the final claim to the payer."
                    : "Create a new claim for the patient."}
              </p>
              {coverageEligibilityId && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Linked to coverage eligibility{" "}
                  <span className="font-mono wrap-anywhere">
                    #{coverageEligibilityId}
                  </span>
                </p>
              )}
            </div>
            <Button variant="outline" asChild>
              <HrefLink
                href={encounterClaimsPath(facilityId, patientId, encounterId)}
              >
                <ArrowLeftIcon />
                Back to Encounter
              </HrefLink>
            </Button>
          </div>

          {showPayerQuery && (
            <PayerQueryBanner
              message={relatedClaimResponse?.disposition ?? undefined}
              createdAt={relatedClaimResponse?.created_date}
              context={payerQueryContext}
            />
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              {isFormPrefillLoading ? (
                <FormPrefillSkeleton />
              ) : (
                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit(onSubmit, (errors) => {
                      console.log("Claim form validation errors:", errors);
                    })}
                    className="flex flex-col gap-8"
                  >
                    <RootFormStateSubscription form={form} />
                    {relatedClaimId && (
                      <ClaimRelatedSection
                        form={form}
                        lockedClaimId={relatedClaimId}
                      />
                    )}
                    <ClaimInsuranceSection
                      form={form}
                      readOnly={isGuidedFlow}
                    />
                    <PlanLevelSupportingInfoSection
                      form={form}
                      coverageEligibilityRequest={coverageEligibilityRequest}
                      claimUse={formUse}
                      isResubmit={isResubmit}
                    />
                    <PlanLevelQuestionnairesSection
                      form={form}
                      coverageEligibilityRequest={coverageEligibilityRequest}
                      claimUse={formUse}
                      isResubmit={isResubmit}
                    />
                    <ClaimItemSection
                      key={`items-${prefillNonce}`}
                      form={form}
                      coverageEligibilityRequest={coverageEligibilityRequest}
                      previousClaim={prefilledClaim}
                      queryResponse={
                        showPayerQuery ? relatedClaimResponse : undefined
                      }
                      lockApprovedItems={lockApprovedItems}
                      isResubmit={isResubmit}
                      walletBalance={validationBalance}
                    />
                    <ClaimAccidentSection form={form} />
                    <ClaimOtherSection form={form} lockedUse={lockedUse} />

                    <div className="flex flex-col gap-4">
                      <WalletBalanceSummary
                        totalAmount={totalClaimAmount}
                        walletBalance={validationBalance}
                      />

                      {form.watch("_total_amount_cap_error") && (
                        <Alert variant="destructive">
                          <AlertCircleIcon aria-hidden="true" />
                          <AlertDescription>
                            {form.watch("_total_amount_cap_error")}
                          </AlertDescription>
                        </Alert>
                      )}

                      {isUnchangedPrefill && (
                        <Alert variant="destructive">
                          <AlertCircleIcon aria-hidden="true" />
                          <AlertDescription>
                            No changes noted. Please update the form before
                            submitting.
                          </AlertDescription>
                        </Alert>
                      )}

                      <div className="flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:justify-end">
                        {(() => {
                          const submitDisabled =
                            isUnchangedPrefill ||
                            isFormPrefillLoading ||
                            !!form.watch("_total_amount_cap_error");
                          const useNoun =
                            lockedUse === "preauthorization"
                              ? "Pre-Authorization"
                              : "Claim";
                          const submitLabel =
                            submitMode === "resubmit"
                              ? `Create & Resubmit ${useNoun}`
                              : `Create & Submit ${useNoun}`;

                          if (!canManuallyResubmit) {
                            return (
                              <Button
                                className="w-full sm:w-auto"
                                type="submit"
                                loading={isSubmitting}
                                disabled={submitDisabled}
                              >
                                {`Create & Submit ${useNoun}`}
                              </Button>
                            );
                          }

                          return (
                            <ButtonGroup className="w-full sm:w-auto">
                              <Button
                                className="flex-1"
                                type="submit"
                                loading={isSubmitting}
                                disabled={submitDisabled}
                              >
                                {submitLabel}
                              </Button>
                              <ButtonGroupSeparator />
                              <DropdownMenu
                                open={submitMenuOpen}
                                onOpenChange={(open) => setSubmitMenuOpen(open)}
                              >
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    size="icon"
                                    disabled={isSubmitting}
                                    aria-label="Submit options"
                                  >
                                    <ChevronDownIcon />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-64"
                                >
                                  <DropdownMenuRadioGroup value={submitMode}>
                                    <DropdownMenuRadioItem
                                      value="submit"
                                      onClick={() => {
                                        setSubmitMode("submit");
                                        setSubmitMenuOpen(false);
                                      }}
                                    >
                                      <div className="flex flex-col gap-0.5">
                                        <span className="font-medium">
                                          Submit
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                          Follow the normal workflow.
                                        </span>
                                      </div>
                                    </DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem
                                      value="resubmit"
                                      onClick={() => {
                                        setSubmitMode("resubmit");
                                        setSubmitMenuOpen(false);
                                      }}
                                    >
                                      <div className="flex flex-col gap-0.5">
                                        <span className="font-medium">
                                          Resubmit
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                          Force the resubmit workflow code.
                                        </span>
                                      </div>
                                    </DropdownMenuRadioItem>
                                  </DropdownMenuRadioGroup>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </ButtonGroup>
                          );
                        })()}
                      </div>
                    </div>
                  </form>
                </Form>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-4 lg:col-span-1 lg:self-start">
              <ClaimFileTemplatesPanel />
              <InsurancePlanDetailsPanel
                selectedInsurances={form.watch("insurance") || []}
                collapsible
                defaultCollapsed
              />
            </div>
          </div>
        </div>
      </GlobalStoreProvider>
    </NhcxScope>
  );
};

function WalletBalanceSummary({
  totalAmount,
  walletBalance,
}: {
  totalAmount: number;
  walletBalance: number | null;
}) {
  if (walletBalance === null) return null;
  const remaining = walletBalance - totalAmount;
  const exceeded = remaining < 0;
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WalletIcon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          Wallet balance summary
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-muted-foreground">
              Total claim amount
            </dt>
            <dd className="text-sm font-medium tabular-nums">
              ₹{totalAmount.toFixed(2)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-muted-foreground">
              Available wallet balance
            </dt>
            <dd className="text-sm font-medium tabular-nums">
              ₹{walletBalance.toFixed(2)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 border-t pt-2">
            <dt className="text-sm text-muted-foreground">
              {exceeded ? "Over by" : "Remaining"}
            </dt>
            <dd
              className={cn(
                "text-sm font-semibold tabular-nums",
                exceeded ? "text-destructive" : "text-primary",
              )}
            >
              ₹{Math.abs(remaining).toFixed(2)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export default CreateClaimPage;
