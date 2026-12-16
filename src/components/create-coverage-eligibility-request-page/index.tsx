import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  COVERAGE_ELIGIBILITY_REQUEST_PURPOSE_CHOICES,
  CoverageEligibilityRequestPurposeChoice,
} from "@/types/coverage_eligibility";
import { Condition, ConditionCategory } from "@/types/condition";
import { FC, useEffect, useMemo, useRef, useState } from "react";
import { useForm, useFormState } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HrefLink,
  encounterClaimsPath,
  useNavigate,
  useQueryParams,
} from "@/lib/router";

import { AlertCircleIcon, ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoverageEligibilityRequestInsuranceSection } from "./coverage-eligibility-request-insurance-section";
import { CoverageEligibilityRequestItemSection } from "./coverage-eligibility-request-item-section";
import { CoverageEligibilityRequestOtherSection } from "./coverage-eligibility-request-other-section";
import { Form } from "@/components/ui/form";
import { GlobalStoreProvider } from "@/hooks/use-global-store";
import { RootFormStateSubscription } from "@/components/common/root-form-state-subscription";
import { InsurancePlanDetailsPanel } from "../insurance-plan-details-panel";
import { FormPrefillSkeleton } from "@/components/common/form-prefill-skeleton";
import { NhcxScope } from "@/components/nhcx-scope";
import { apis } from "@/apis";
import { createCoverageEligibilityRequestFormSchema } from "./schema";
import { normalizeImplantItemsFromPrefill } from "@/lib/benefit-item-validation";
import { setResubmitIntent } from "@/lib/resubmit-intent";
import { readInlineAttachment, toast } from "@/lib/utils";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

function parsePurposeQueryParam(
  value: unknown,
): CoverageEligibilityRequestPurposeChoice | null {
  if (typeof value !== "string") return null;
  const lower = value.toLowerCase();
  const match = COVERAGE_ELIGIBILITY_REQUEST_PURPOSE_CHOICES.find(
    (choice) => choice === lower,
  );
  return match ?? null;
}

function parseStringParam(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export type CreateCoverageEligibilityRequestPageProps = {
  facilityId: string;
  patientId: string;
  encounterId: string;
};

const CreateCoverageEligibilityRequestPage: FC<
  CreateCoverageEligibilityRequestPageProps
> = ({ facilityId, patientId, encounterId }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [queryParams] = useQueryParams();

  const lockedPurpose = useMemo(
    () => parsePurposeQueryParam(queryParams?.purpose),
    [queryParams?.purpose],
  );

  const linkedCoverageEligibilityId = useMemo(
    () => parseStringParam(queryParams?.coverage_eligibility),
    [queryParams?.coverage_eligibility],
  );

  // The `mode` param distinguishes how the auth-requirements form was entered:
  //   - "enhancement": enhancing an already-approved pre-auth -> enhancement
  //     validation applies.
  //   - "resubmit": resubmitting -> enhancement validation skipped and the
  //     resubmit intent is carried through to the claim form.
  //   - "retry": resending a coverage eligibility request that failed. The
  //     prefilled request may be submitted unchanged.
  //   - undefined: initial / cancelled / pre-approval building -> no enhancement
  //     validation.
  // Enhancement and resubmit are mutually exclusive, so a single enum models them.
  const ceMode = useMemo(
    () => parseStringParam(queryParams?.mode),
    [queryParams?.mode],
  );
  const isResubmitMode = ceMode === "resubmit";
  const isEnhancementMode = ceMode === "enhancement";
  const isRetryMode = ceMode === "retry";

  const initialPurpose: CoverageEligibilityRequestPurposeChoice[] = useMemo(
    () => (lockedPurpose ? [lockedPurpose] : ["validation"]),
    [lockedPurpose],
  );

  const form = useForm<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >({
    resolver: zodResolver(createCoverageEligibilityRequestFormSchema),
    mode: "onChange",
    defaultValues: {
      facility: facilityId,
      patient: patientId,
      encounter: encounterId,
      status: "active",
      priority: "normal",
      purpose: initialPurpose,
    },
  });

  const { isDirty, isValid } = useFormState({ control: form.control });
  const [hasLinkedCePrefill, setHasLinkedCePrefill] = useState(false);
  const [prefillNonce, setPrefillNonce] = useState(0);
  const isUnchangedPrefill =
    hasLinkedCePrefill && !isDirty && !isRetryMode;

  const isAuthRequirements = lockedPurpose === "auth-requirements";

  const didPrefillFromLinkedCeRef = useRef(false);

  const { data: linkedCoverageEligibilityRequest, isFetching: isLinkedCeLoading } =
    useQuery({
    queryKey: ["coverage-eligibility-request", linkedCoverageEligibilityId],
    queryFn: () =>
      apis.coverageEligibilityRequest.get(
        linkedCoverageEligibilityId as string,
      ),
    enabled: !!linkedCoverageEligibilityId,
  });

  const requireEnhancementAllowed = useMemo(
    () => Boolean(isAuthRequirements && isEnhancementMode),
    [isAuthRequirements, isEnhancementMode],
  );

  const prefilledItemSequences = useMemo(() => {
    if (!linkedCoverageEligibilityRequest) return new Set<number>();
    return new Set(
      (linkedCoverageEligibilityRequest.item ?? []).map((it, idx) =>
        typeof it.sequence === "number" && it.sequence > 0
          ? it.sequence
          : idx + 1,
      ),
    );
  }, [linkedCoverageEligibilityRequest]);

  const { data: encounterDiagnoses, isFetching: isDiagnosesLoading } = useQuery({
    queryKey: ["cer-encounter-diagnoses", patientId, encounterId],
    queryFn: async (): Promise<Condition[]> => {
      const res = await apis.diagnosis.list(patientId, {
        encounter: encounterId,
        category: [ConditionCategory.encounter_diagnosis],
        ordering: "-created_date",
      });
      return res.results || [];
    },
    enabled: !!patientId && !!encounterId && isAuthRequirements,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (didPrefillFromLinkedCeRef.current) return;
    if (!linkedCoverageEligibilityId) return;
    if (!linkedCoverageEligibilityRequest) return;

    didPrefillFromLinkedCeRef.current = true;

    const current = form.getValues();

    const ceInsurance = linkedCoverageEligibilityRequest.insurance ?? [];
    const ceItems = linkedCoverageEligibilityRequest.item ?? [];
    const ceSupportingInfo =
      linkedCoverageEligibilityRequest.supporting_info ?? [];

    const mappedInsurance = ceInsurance.map((ins, idx) => ({
      sequence:
        typeof ins.sequence === "number" && ins.sequence > 0
          ? ins.sequence
          : idx + 1,
      focal: !!ins.focal,
      policy: ins.policy,
    }));
    if (mappedInsurance.length > 0 && !mappedInsurance.some((i) => i.focal)) {
      mappedInsurance[0].focal = true;
    }

    const supportingInfo = ceSupportingInfo
      .filter((s) => s.value_string || s.value_attachment)
      .map((s) => ({
        sequence: s.sequence,
        value_string: s.value_string,
        value_attachment: s.value_attachment,
      }));

    const mappedItems = normalizeImplantItemsFromPrefill(
      ceItems.map((it, idx) => ({
        sequence:
          typeof it.sequence === "number" && it.sequence > 0
            ? it.sequence
            : idx + 1,
        supporting_info_sequence: it.supporting_info_sequence ?? [],
        category: it.category,
        product_or_service: it.product_or_service,
        modifier: it.modifier ?? [],
        quantity: {
          value: Number(it.quantity?.value) > 0 ? Number(it.quantity?.value) : 1,
          unit: it.quantity?.unit,
        },
        diagnosis: (it.diagnosis ?? []).map((d) => ({
          diagnosis_reference: d.diagnosis_reference?.id,
          diagnosis_code: d.diagnosis_code,
        })),
      })),
    );

    if (mappedInsurance.length > 0) {
      current.insurance = mappedInsurance;
    }
    if (supportingInfo.length > 0) {
      current.supporting_info = supportingInfo;
    }
    if (mappedItems.length > 0) {
      current.item = mappedItems;
    }

    form.reset(current, { keepDefaultValues: false });
    setHasLinkedCePrefill(true);
    setPrefillNonce((n) => n + 1);
  }, [linkedCoverageEligibilityId, linkedCoverageEligibilityRequest, form]);

  const defaultItemDiagnoses = useMemo(
    () =>
      (encounterDiagnoses ?? []).map((c) => ({
        diagnosis_reference: undefined as string | undefined,
        diagnosis_code: c.code,
      })),
    [encounterDiagnoses],
  );

  const { mutate: checkCoverageEligibility, isPending: checkIsPending } =
    useMutation({
    mutationFn: apis.coverageEligibilityRequest.check,
    onSuccess: () => {
      toast.success("Coverage check submitted successfully");
      navigate(
        `/facility/${facilityId}/patient/${patientId}/encounter/${encounterId}/claims`,
      );
    },
  });

  const {
    mutate: createCoverageEligibilityRequest,
    isPending: createCoverageEligibilityRequestIsPending,
  } = useMutation({
    mutationFn: apis.coverageEligibilityRequest.create,
    onSuccess: (data) => {
      form.reset();
      toast.success("Coverage check created successfully");
      if (isResubmitMode) {
        setResubmitIntent(encounterId);
      }
      checkCoverageEligibility(data.id);
      queryClient.invalidateQueries({
        queryKey: ["coverage-eligibility-requests", encounterId],
      });
    },
  });

  const isFormPrefillLoading =
    (!!linkedCoverageEligibilityId &&
      (isLinkedCeLoading || !hasLinkedCePrefill)) ||
    (isAuthRequirements &&
      !!patientId &&
      !!encounterId &&
      isDiagnosesLoading &&
      !hasLinkedCePrefill);

  const isSubmitting =
    createCoverageEligibilityRequestIsPending || checkIsPending;

  async function onSubmit(
    values: z.infer<typeof createCoverageEligibilityRequestFormSchema>,
  ) {
    if (isUnchangedPrefill) {
      toast.error("No changes noted. Please update the form before submitting.");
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

      createCoverageEligibilityRequest(updatedValues);
    } catch (error) {
      console.error("Error in onSubmit:", error);
    }
  }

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
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-2xl leading-tight font-bold">
                {lockedPurpose === "auth-requirements"
                  ? "Check Auth Requirements"
                  : lockedPurpose === "validation"
                    ? "Check Coverage Balance"
                    : lockedPurpose === "discovery"
                      ? "Coverage Discovery"
                      : lockedPurpose === "benefits"
                        ? "Benefits Check"
                        : "Check Coverage Eligibility"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {isRetryMode
                  ? "The previous request failed. Review the details and submit again."
                  : lockedPurpose === "auth-requirements"
                    ? "Discover what documents and questionnaires are required for pre-authorisation."
                    : lockedPurpose === "validation"
                      ? "Confirm the policy is active and check the available wallet balance."
                      : "Check the coverage eligibility for the patient."}
              </p>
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

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              {isFormPrefillLoading ? (
                <FormPrefillSkeleton />
              ) : (
                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="flex flex-col gap-8"
                  >
                    <RootFormStateSubscription form={form} />
                    <CoverageEligibilityRequestInsuranceSection
                      form={form}
                      readOnly={
                        lockedPurpose !== null && lockedPurpose !== "validation"
                      }
                    />
                    {lockedPurpose !== "validation" && (
                      <CoverageEligibilityRequestItemSection
                        key={`cer-items-${prefillNonce}`}
                        form={form}
                        defaultItemDiagnoses={
                          isAuthRequirements ? defaultItemDiagnoses : []
                        }
                        requireEnhancementAllowed={requireEnhancementAllowed}
                        prefilledItemSequences={prefilledItemSequences}
                        lockedItemSequences={
                          isEnhancementMode ? prefilledItemSequences : undefined
                        }
                      />
                    )}
                    <CoverageEligibilityRequestOtherSection
                      form={form}
                      lockedPurpose={lockedPurpose}
                    />

                    <div className="flex flex-col gap-4">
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
                        <Button
                          className="w-full sm:w-auto"
                          type="submit"
                          loading={isSubmitting}
                          disabled={
                            isUnchangedPrefill ||
                            isFormPrefillLoading ||
                            !isValid
                          }
                        >
                          {isRetryMode
                            ? "Retry Submission"
                            : lockedPurpose === "auth-requirements"
                              ? "Check Auth Requirements"
                              : lockedPurpose === "validation"
                                ? "Check Coverage Balance"
                                : lockedPurpose === "discovery"
                                  ? "Discover Coverage"
                                  : lockedPurpose === "benefits"
                                    ? "Check Benefits"
                                    : "Check Coverage Eligibility"}
                        </Button>
                      </div>
                    </div>
                  </form>
                </Form>
              )}
            </div>

            <div className="min-w-0 lg:col-span-1">
              <InsurancePlanDetailsPanel
                selectedInsurances={form.watch("insurance") || []}
              />
            </div>
          </div>
        </div>
      </GlobalStoreProvider>
    </NhcxScope>
  );
};

export default CreateCoverageEligibilityRequestPage;
