import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import {
  ArrowRightIcon,
  BanIcon,
  ClipboardListIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  ClaimTimelineCard,
  CoverageEligibilityTimelineCard,
} from "./timeline-cards";
import {
  EncounterPrereqsSkeleton,
  TimelineSkeleton,
} from "@/components/common/timeline-skeleton";
import {
  buildTimeline,
  deriveValidationOutcome,
  findCancellablePreauth,
  findLatestClaim,
  findLatestClaimWithSuccessfulResponse,
  getWalletRemaining,
  hasValidationPurpose,
  isAwaitingResponse,
  isLatestRecord,
} from "./flow";

import FlowPrerequisitesGate, {
  FlowPrerequisitesTimelineGate,
} from "./flow-prerequisites-gate";
import { hasDemographicMismatch } from "./demographics";
import { useFlowPrerequisites } from "./use-flow-prerequisites";
import { useLinkPatientValidation } from "./use-link-patient-validation";
import { WalletBalanceCard } from "./wallet-balance-card";

import { Button } from "@/components/ui/button";
import { Condition, ConditionCategory } from "@/types/condition";
import { CyclicalConsentPanel } from "./cyclical-consent-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Encounter } from "@/types/encounter";
import { FC } from "react";
import { GlobalStoreProvider } from "@/hooks/use-global-store";
import { HrefLink } from "@/lib/router";
import { NhcxScope } from "@/components/nhcx-scope";
import { Patient } from "@/types/patient";
import { apis } from "@/apis";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

export type EncounterTabProps = {
  encounter: Encounter;
  patient: Patient;
};

const NhcxEncounterTab: FC<EncounterTabProps> = ({ encounter, patient }) => {
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({ refetchType: "active" });
    } finally {
      setIsRefreshing(false);
    }
  };

  const { data: coverages, isLoading: isLoadingCoverages } = useQuery({
    queryKey: ["coverage-eligibility-requests", encounter?.id],
    queryFn: () =>
      apis.coverageEligibilityRequest.list({
        encounter: encounter?.id,
      }),
    enabled: !!encounter?.id,
    refetchInterval: (query) => {
      const results = query.state.data?.results ?? [];
      const latestValidation = results
        .filter(hasValidationPurpose)
        .slice()
        .sort(
          (a, b) =>
            new Date(b.created_date).getTime() -
            new Date(a.created_date).getTime(),
        )[0];
      return latestValidation && isAwaitingResponse(latestValidation)
        ? 5000
        : false;
    },
  });

  const encounterCoverages = coverages?.results ?? [];
  const manualCoverages = encounterCoverages.filter((c) => !c.is_automatic);
  const hasEncounterValidation = manualCoverages.some(hasValidationPurpose);

  const { isLinking } = useLinkPatientValidation({
    encounterId: encounter?.id,
    patientId: patient?.id,
    hasEncounterValidation,
  });

  const { data: claims, isLoading: isLoadingClaims } = useQuery({
    queryKey: ["claims", encounter?.id],
    queryFn: () =>
      apis.claim.list({
        encounter: encounter?.id,
      }),
    enabled: !!encounter?.id,
  });

  const { data: encounterAccount } = useQuery({
    queryKey: ["encounter-account", encounter?.facility.id, encounter?.id],
    queryFn: async () => {
      const res = await apis.account.list(encounter.facility.id, {
        encounter: encounter?.id,
      });
      return res.results?.[0] ?? null;
    },
    enabled: !!encounter?.facility.id && !!encounter?.id,
  });

  const { data: accountPreAuths } = useQuery({
    queryKey: ["account-preauths", encounterAccount?.id],
    queryFn: async () => {
      const res = await apis.claim.list({ account: encounterAccount!.id });
      return (res.results ?? []).filter(
        (claim) =>
          claim.use === "preauthorization" && claim.status !== "cancelled",
      );
    },
    enabled: !!encounterAccount?.id,
  });

  const { data: healthFacility, isLoading: isHealthFacilityLoading } = useQuery(
    {
      queryKey: ["healthFacility", encounter?.facility.id],
      queryFn: () => apis.healthFacility.get(encounter?.facility.id),
      enabled: !!encounter?.facility.id,
    },
  );

  const { data: provider, isLoading: isProviderLoading } = useQuery({
    queryKey: ["provider", encounter?.facility.id],
    queryFn: () => apis.provider.get(encounter?.facility.id),
    enabled: !!encounter?.facility.id,
  });

  const { data: abhaNumber } = useQuery({
    queryKey: ["abhaNumber", patient?.id],
    queryFn: () => apis.abhaNumber.get(patient.id),
    enabled: !!patient?.id,
  });

  const { data: encounterDiagnoses, isFetching: isLoadingDiagnoses } = useQuery(
    {
      queryKey: ["encounter-diagnoses", patient?.id, encounter?.id],
      queryFn: async (): Promise<Condition[]> => {
        const res = await apis.diagnosis.list(patient.id, {
          encounter: encounter.id,
          category: [ConditionCategory.encounter_diagnosis],
          ordering: "-created_date",
        });
        return res.results ?? [];
      },
      enabled: !!patient?.id && !!encounter?.id,
      staleTime: 60 * 1000,
    },
  );

  const isLoadingPrereqs = isHealthFacilityLoading || isProviderLoading;
  const hasHealthFacility = !!healthFacility;
  const hasProvider = !!provider;
  const isLoadingTimeline =
    isLinking ||
    (isLoadingCoverages && coverages === undefined) ||
    (isLoadingClaims && claims === undefined);

  const hasDiagnosis = (encounterDiagnoses?.length ?? 0) > 0;
  const hasCareTeam = (encounter?.care_team?.length ?? 0) > 0;
  const showClinicalDetailsWarning =
    !isLoadingDiagnoses && (!hasDiagnosis || !hasCareTeam);

  const flowPrerequisites = useFlowPrerequisites(encounter, patient);
  const { beforeCeValidation, afterCeValidation } = flowPrerequisites;

  const validationRequests = manualCoverages.filter(hasValidationPurpose);
  const latestValidation = validationRequests
    .slice()
    .sort(
      (a, b) =>
        new Date(b.created_date).getTime() - new Date(a.created_date).getTime(),
    )[0];
  const validationOutcome = latestValidation
    ? deriveValidationOutcome(latestValidation)
    : null;

  const isHardStop =
    validationOutcome?.kind === "policy-inactive" ||
    validationOutcome?.kind === "no-balance";

  const demographicMismatch =
    latestValidation && !flowPrerequisites.isChild
      ? hasDemographicMismatch(latestValidation, patient, abhaNumber)
      : false;

  const showInitialCTA = !latestValidation;

  const latestValidationForWallet = encounterCoverages
    .filter(hasValidationPurpose)
    .slice()
    .sort(
      (a, b) =>
        new Date(b.created_date).getTime() - new Date(a.created_date).getTime(),
    )[0];

  const walletRemaining = getWalletRemaining(latestValidationForWallet);

  const latestCoverageEligibilityId = manualCoverages
    .slice()
    .sort(
      (a, b) =>
        new Date(b.created_date).getTime() - new Date(a.created_date).getTime(),
    )[0]?.id;

  const encounterOwnClaims = claims?.results ?? [];
  const encounterOwnClaimIds = new Set(encounterOwnClaims.map((c) => c.id));
  const linkedCyclePreAuth = (accountPreAuths ?? []).find(
    (c) => !encounterOwnClaimIds.has(c.id),
  );

  const hasSubmittedCycleClaim =
    !!linkedCyclePreAuth &&
    encounterOwnClaims.some(
      (c) =>
        c.use === "claim" && c.status !== "draft" && c.status !== "cancelled",
      // c.related?.some((r) => r.claim?.id === linkedCyclePreAuth.id),
    );
  const encounterClaims = [
    ...encounterOwnClaims,
    ...(accountPreAuths ?? []).filter((c) => !encounterOwnClaimIds.has(c.id)),
  ];
  const latestClaim = findLatestClaim(encounterClaims);
  const latestClaimId =
    latestClaim?.status === "cancelled" ? undefined : latestClaim?.id;
  const latestSuccessfulClaimId =
    findLatestClaimWithSuccessfulResponse(encounterClaims)?.id;
  const cancellablePreauthId = findCancellablePreauth(encounterClaims)?.id;

  const timeline = buildTimeline(manualCoverages, encounterClaims, {
    afterCeValidationSatisfied: afterCeValidation.isSatisfied,
  });

  return (
    <NhcxScope>
      <GlobalStoreProvider
        initialStore={{
          encounter,
          patient,
        }}
      >
        <div className="flex flex-col gap-4 py-4">
          {isLoadingPrereqs && <EncounterPrereqsSkeleton />}

          {!isLoadingPrereqs && !hasHealthFacility && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>Health Facility Required</AlertTitle>
              <AlertDescription>
                No health facility is linked to this facility. Please go to
                Settings → General to link a health facility before proceeding.
              </AlertDescription>
              <AlertAction>
                <Button asChild variant="outline" size="sm">
                  <HrefLink
                    href={`/facility/${encounter?.facility.id}/settings/general`}
                  >
                    Go to Settings
                  </HrefLink>
                </Button>
              </AlertAction>
            </Alert>
          )}

          {!isLoadingPrereqs && hasHealthFacility && !hasProvider && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>NHCX Provider Required</AlertTitle>
              <AlertDescription>
                No NHCX provider is configured for this facility. Please go to
                Settings → General to create an NHCX provider before
                proceeding.
              </AlertDescription>
              <AlertAction>
                <Button asChild variant="outline" size="sm">
                  <HrefLink
                    href={`/facility/${encounter?.facility.id}/settings/general`}
                  >
                    Go to Settings
                  </HrefLink>
                </Button>
              </AlertAction>
            </Alert>
          )}

          {!isLoadingPrereqs && hasHealthFacility && hasProvider && (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  {/* The host already titles the tab; this is a section heading. */}
                  <h3 className="text-lg font-semibold">
                    Insurance Claim Flow
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Step-by-step coverage validation, pre-authorization and
                    claim submission for this encounter.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="shrink-0"
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                >
                  <RefreshCwIcon
                    className={cn(isRefreshing && "animate-spin")}
                    aria-hidden="true"
                  />
                  Refresh
                </Button>
              </div>

              {latestValidationForWallet && (
                <WalletBalanceCard
                  request={latestValidationForWallet}
                  encounterId={encounter.id}
                />
              )}

              {showClinicalDetailsWarning && (
                <Alert variant="warning">
                  <TriangleAlertIcon aria-hidden="true" />
                  <AlertTitle>Clinical Details Required</AlertTitle>
                  <AlertDescription>
                    {!hasDiagnosis && !hasCareTeam
                      ? "This encounter is missing a diagnosis and a care team. Add both before raising a pre-authorisation or claim."
                      : !hasDiagnosis
                        ? "This encounter is missing a diagnosis. Add one before raising a pre-authorisation or claim."
                        : "This encounter is missing a care team. Add one before raising a pre-authorisation or claim."}
                  </AlertDescription>
                  <AlertAction>
                    <Button asChild variant="outline" size="sm">
                      <HrefLink
                        href={`/facility/${encounter?.facility.id}/patient/${patient?.id}/encounter/${encounter?.id}/updates`}
                      >
                        Update Encounter
                      </HrefLink>
                    </Button>
                  </AlertAction>
                </Alert>
              )}
              {beforeCeValidation.isLoading && <TimelineSkeleton count={2} />}

              {!beforeCeValidation.isLoading &&
                !beforeCeValidation.isSatisfied && (
                  <FlowPrerequisitesGate
                    title="PMJAY requirements not met"
                    description="The following details are mandatory before coverage eligibility validation can be started for this"
                    state={beforeCeValidation}
                    ageUnknown={flowPrerequisites.ageUnknown}
                    patientUpdateHref={flowPrerequisites.patientUpdateHref}
                    isChild={flowPrerequisites.isChild}
                  />
                )}

              {beforeCeValidation.isSatisfied && (
                <>
                  {!isLoadingTimeline &&
                    linkedCyclePreAuth &&
                    !hasSubmittedCycleClaim && (
                      <CyclicalConsentPanel
                        encounter={encounter}
                        patient={patient}
                        preAuth={linkedCyclePreAuth}
                      />
                    )}
                  {!isLoadingTimeline && showInitialCTA && (
                    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                          <ShieldCheckIcon
                            className="size-5"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <h3 className="text-base font-semibold">
                            Start with a Coverage Balance Check
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            Confirm the patient’s policy is active and has
                            wallet balance before checking what is needed for
                            pre-authorisation.
                          </p>
                        </div>
                      </div>
                      <Button asChild className="shrink-0">
                        <HrefLink href="coverages/new?purpose=validation">
                          Check Coverage Balance
                          <ArrowRightIcon />
                        </HrefLink>
                      </Button>
                    </div>
                  )}

                  {!isLoadingTimeline && isHardStop && (
                    <Alert variant="destructive">
                      <BanIcon aria-hidden="true" />
                      <AlertTitle>Flow blocked</AlertTitle>
                      <AlertDescription>
                        {validationOutcome?.kind === "policy-inactive"
                          ? "The patient’s policy is inactive."
                          : "The patient’s wallet balance is exhausted."}{" "}
                        No further authorisation or claim actions can be taken
                        on this encounter.
                      </AlertDescription>
                      <AlertAction>
                        <Button asChild variant="outline" size="sm">
                          <HrefLink href="coverages/new?purpose=validation">
                            Re-check Coverage Balance
                          </HrefLink>
                        </Button>
                      </AlertAction>
                    </Alert>
                  )}

                  {!isLoadingTimeline && !isHardStop && demographicMismatch && (
                    <Alert variant="destructive">
                      <BanIcon aria-hidden="true" />
                      <AlertTitle>
                        Flow blocked: demographic mismatch
                      </AlertTitle>
                      <AlertDescription>
                        The patient’s details do not match the records returned
                        by the payer. Correct the patient’s details so they
                        match, then re-run the coverage check before proceeding
                        with pre-authorisation or claims.
                      </AlertDescription>
                      <AlertAction>
                        {flowPrerequisites.patientUpdateHref && (
                          <Button asChild variant="outline" size="sm">
                            <HrefLink
                              href={flowPrerequisites.patientUpdateHref}
                            >
                              Update Patient Details
                            </HrefLink>
                          </Button>
                        )}
                        <Button asChild variant="outline" size="sm">
                          <HrefLink href="coverages/new?purpose=validation">
                            Re-check Coverage Balance
                          </HrefLink>
                        </Button>
                      </AlertAction>
                    </Alert>
                  )}

                  {isLoadingTimeline && <TimelineSkeleton count={3} />}

                  {!isLoadingTimeline &&
                    timeline.length === 0 &&
                    !showInitialCTA && (
                      <EmptyState
                        className="py-12"
                        icon={
                          <ClipboardListIcon
                            className="size-6 text-primary"
                            aria-hidden="true"
                          />
                        }
                        title="No activity yet."
                      />
                    )}

                  {timeline.map((entry) => {
                    if (entry.kind === "prerequisites-gate") {
                      return (
                        <FlowPrerequisitesTimelineGate
                          key={`gate-${entry.anchor}-${entry.phase}`}
                          title="Additional details required"
                          description="Complete the following before proceeding with pre-authorisation or claim submission."
                          state={afterCeValidation}
                        />
                      );
                    }

                    const isCurrent = isLatestRecord(timeline, entry);
                    if (entry.kind === "ce") {
                      return (
                        <CoverageEligibilityTimelineCard
                          key={`ce-${entry.record.id}`}
                          request={entry.record}
                          encounterId={encounter.id}
                          isCurrent={isCurrent}
                          latestClaimId={latestClaimId}
                          latestSuccessfulClaimId={latestSuccessfulClaimId}
                          afterCeValidationSatisfied={
                            afterCeValidation.isSatisfied
                          }
                          patient={patient}
                          abhaNumber={abhaNumber}
                          isChild={flowPrerequisites.isChild}
                        />
                      );
                    }
                    return (
                      <ClaimTimelineCard
                        key={`claim-${entry.record.id}`}
                        claim={entry.record}
                        encounterId={encounter.id}
                        encounterStatus={encounter.status}
                        isCurrent={isCurrent}
                        latestCoverageEligibilityId={
                          latestCoverageEligibilityId
                        }
                        latestClaimId={latestClaimId}
                        latestSuccessfulClaimId={latestSuccessfulClaimId}
                        cancellablePreauthId={cancellablePreauthId}
                        walletRemaining={walletRemaining}
                      />
                    );
                  })}
                </>
              )}
            </>
          )}
        </div>
      </GlobalStoreProvider>
    </NhcxScope>
  );
};

export default NhcxEncounterTab;
