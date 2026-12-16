import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  BanIcon,
  CheckCircle2Icon,
  ClockIcon,
  MoreHorizontalIcon,
  PlusCircleIcon,
  RotateCwIcon,
  SendIcon,
  ShieldAlertIcon,
  XCircleIcon,
} from "lucide-react";
import { FC, ReactNode, useState } from "react";
import {
  NDHM_CANCEL_REASON_CODES,
  NDHM_REPROCESS_REASON_CODES,
} from "@/lib/ndhm-reason-codes";
import {
  isUnspecifiedProcedureCode,
  isUnspecifiedProcedureOnly,
} from "@/lib/benefit-item-validation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "@/lib/utils";
import {
  DISCHARGE_SENT_MESSAGE,
  deriveClaimOutcome,
  deriveValidationOutcome,
  getApprovalShortfallPercent,
  getClaimCopay,
  getReprocessDefaultAmount,
  hasAuthRequirementsPurpose,
  hasValidationPurpose,
  isDischargeRequest,
  isEncounterDischarged,
  shouldOfferDispute,
} from "./flow";
import {
  buildDemographicChecks,
  getValidationDemographicEntry,
} from "./demographics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { AbhaNumber } from "@/types/abha_number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Claim } from "@/types/claim";
import ClaimCard from "../claim-encounter-tab/claim-card";
import { Coding } from "@/types/base";
import CoverageEligibilityCard from "../coverage-encounter-tab/coverage-eligibility-card";
import {
  CoverageEligibilityRequest,
  CoverageEligibilityRequestPurposeChoice,
} from "@/types/coverage_eligibility";
import { DemographicCheck } from "./demographics";
import { EncounterStatus } from "@/types/encounter";
import { HrefLink } from "@/lib/router";
import { InlineAttachment } from "@/types/file_upload";
import { Patient } from "@/types/patient";
import { ReasonDialog } from "./reason-dialog";
import { apis } from "@/apis";

interface BaseProps {
  encounterId: string;
  isCurrent: boolean;
}

function ActionButton({
  to,
  label,
  icon,
  trailingIcon,
  variant = "default",
  size = "sm",
  onClick,
  disabled,
  tooltip,
}: {
  to?: string;
  label: ReactNode;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  variant?:
    | "default"
    | "outline"
    | "secondary"
    | "ghost"
    | "destructive"
    | "link";
  size?: "sm" | "default";
  onClick?: () => void;
  disabled?: boolean;
  tooltip?: ReactNode;
}) {
  const inner = (
    <>
      {icon}
      {label}
      {trailingIcon}
    </>
  );

  let button: ReactNode;
  if (to && !disabled) {
    button = (
      <Button asChild variant={variant} size={size}>
        <HrefLink href={to}>{inner}</HrefLink>
      </Button>
    );
  } else {
    button = (
      <Button
        variant={variant}
        size={size}
        onClick={onClick}
        disabled={disabled}
      >
        {inner}
      </Button>
    );
  }

  if (disabled && tooltip) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">{button}</span>
        </TooltipTrigger>
        <TooltipContent>{tooltip}</TooltipContent>
      </Tooltip>
    );
  }

  return button;
}

interface MenuItem {
  label: string;
  icon?: ReactNode;
  to?: string;
  onClick?: () => void;
  destructive?: boolean;
}

function PendingResponseBanner({ message }: { message: string }) {
  return (
    <Alert variant="warning">
      <ClockIcon className="motion-safe:animate-pulse" aria-hidden="true" />
      <AlertTitle>Waiting for payer response</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function ResponseErrorBanner({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <XCircleIcon aria-hidden="true" />
      <AlertTitle>Payer returned an error</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function DischargeNotApprovedBanner({
  queried,
  note,
}: {
  queried: boolean;
  note?: string | null;
}) {
  return (
    <Alert variant="warning">
      <AlertCircleIcon aria-hidden="true" />
      <AlertTitle>
        {queried
          ? "The payer queried the discharge"
          : "The payer rejected the discharge"}
      </AlertTitle>
      <AlertDescription>
        {note?.trim() && <p className="wrap-anywhere">{note}</p>}
        <p>The claim is raised once the payer approves the discharge.</p>
      </AlertDescription>
    </Alert>
  );
}

function DemographicMismatchBanner({ checks }: { checks: DemographicCheck[] }) {
  return (
    <Alert variant="destructive">
      <BanIcon aria-hidden="true" />
      <AlertTitle>Demographic verification failed</AlertTitle>
      <AlertDescription>
        The patient's details on record do not match what the payer returned.
        Resolve the mismatch before proceeding with pre-authorisation or
        claims.
        <div className="mt-2 divide-y divide-border rounded-md border bg-background text-foreground">
          {checks.map((check) => (
            <div
              key={check.label}
              className="flex flex-col gap-0.5 px-3 py-2 sm:grid sm:grid-cols-[8rem_1fr_1fr] sm:items-center sm:gap-2"
            >
              <span className="text-sm font-medium">{check.label}</span>
              <span className="min-w-0 text-xs wrap-anywhere">
                <span className="text-muted-foreground">Record: </span>
                {check.expected}
              </span>
              <span className="min-w-0 text-xs wrap-anywhere">
                <span className="text-muted-foreground">Payer: </span>
                {check.received}
              </span>
            </div>
          ))}
        </div>
      </AlertDescription>
    </Alert>
  );
}

function MoreActionsMenu({ items }: { items: MenuItem[] }) {
  if (items.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label="More actions">
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item, idx) => {
          const variant = item.destructive ? "destructive" : "default";
          if (item.to) {
            return (
              <DropdownMenuItem key={idx} variant={variant} asChild>
                <HrefLink href={item.to}>
                  {item.icon}
                  {item.label}
                </HrefLink>
              </DropdownMenuItem>
            );
          }
          return (
            <DropdownMenuItem
              key={idx}
              variant={variant}
              onClick={() => item.onClick?.()}
            >
              {item.icon}
              {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function coverageRetryPurpose(
  request: CoverageEligibilityRequest,
): CoverageEligibilityRequestPurposeChoice {
  if (hasValidationPurpose(request)) return "validation";
  if (hasAuthRequirementsPurpose(request)) return "auth-requirements";
  return request.purpose[0] ?? "validation";
}

function buildCoverageNewUrl({
  purpose,
  coverageEligibilityId,
  mode,
}: {
  purpose: CoverageEligibilityRequestPurposeChoice;
  coverageEligibilityId?: string;
  mode?: "retry";
}): string {
  const params = new URLSearchParams({ purpose });
  if (coverageEligibilityId) {
    params.set("coverage_eligibility", coverageEligibilityId);
  }
  if (mode) {
    params.set("mode", mode);
  }
  return `coverages/new?${params.toString()}`;
}

function buildClaimNewUrl({
  use,
  coverageEligibilityId,
  claimId,
  relatedClaimId,
}: {
  use: "claim" | "preauthorization";
  coverageEligibilityId?: string;
  claimId?: string;
  relatedClaimId?: string;
}): string {
  const params = new URLSearchParams({ use });
  if (coverageEligibilityId) {
    params.set("coverage_eligibility", coverageEligibilityId);
  }
  if (claimId) {
    params.set("claim", claimId);
  }
  if (relatedClaimId) {
    params.set("related", relatedClaimId);
  }
  return `claims/new?${params.toString()}`;
}

interface ClaimRedirectParams {
  latestClaimId?: string;
  latestSuccessfulClaimId?: string;
}

function standardClaimRedirectParams({
  latestClaimId,
  latestSuccessfulClaimId,
}: ClaimRedirectParams) {
  return {
    claimId: latestClaimId,
    relatedClaimId: latestSuccessfulClaimId,
  };
}

interface CoverageEligibilityTimelineCardProps extends BaseProps {
  request: CoverageEligibilityRequest;
  latestClaimId?: string;
  latestSuccessfulClaimId?: string;
  afterCeValidationSatisfied?: boolean;
  patient?: Patient;
  abhaNumber?: AbhaNumber;
  isChild?: boolean;
}

export const CoverageEligibilityTimelineCard: FC<
  CoverageEligibilityTimelineCardProps
> = ({
  request,
  encounterId,
  isCurrent,
  latestClaimId,
  latestSuccessfulClaimId,
  afterCeValidationSatisfied = true,
  patient,
  abhaNumber,
  isChild = false,
}) => {
  const queryClient = useQueryClient();
  const submitMutation = useMutation({
    mutationFn: (id: string) => apis.coverageEligibilityRequest.check(id),
    onSuccess: () => {
      toast.success("Coverage check submitted to payer");
      queryClient.invalidateQueries({
        queryKey: ["coverage-eligibility-requests", encounterId],
      });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit coverage check");
    },
  });

  const isValidation = hasValidationPurpose(request);
  const isAuthRequirements = hasAuthRequirementsPurpose(request);
  const validationOutcome = isValidation
    ? deriveValidationOutcome(request)
    : null;
  const response = request.latest_response;

  const demographicEntry =
    isValidation && !isChild
      ? getValidationDemographicEntry(request)
      : undefined;
  const demographicChecks = demographicEntry
    ? buildDemographicChecks(demographicEntry, patient, abhaNumber)
    : [];
  const hasDemographicConflict =
    validationOutcome?.kind === "ok" &&
    demographicChecks.some((check) => check.status === "mismatch");

  let footerActions: ReactNode = null;
  let headerBanner: ReactNode = null;

  if (
    validationOutcome?.kind === "policy-inactive" ||
    validationOutcome?.kind === "no-balance"
  ) {
    headerBanner = (
      <Alert variant="destructive">
        <BanIcon aria-hidden="true" />
        <AlertTitle>Hard stop</AlertTitle>
        <AlertDescription>{validationOutcome.message}</AlertDescription>
      </Alert>
    );
  } else if (hasDemographicConflict) {
    headerBanner = (
      <DemographicMismatchBanner
        checks={demographicChecks.filter((c) => c.status === "mismatch")}
      />
    );
  }

  const retryAction = (
    <ActionButton
      to={buildCoverageNewUrl({
        purpose: coverageRetryPurpose(request),
        coverageEligibilityId: request.id,
        mode: "retry",
      })}
      label="Retry Again"
      icon={<RotateCwIcon />}
    />
  );

  const submitAction = (
    <ActionButton
      label={submitMutation.isPending ? "Submitting…" : "Submit to Payer"}
      icon={<SendIcon />}
      onClick={() => submitMutation.mutate(request.id)}
      disabled={submitMutation.isPending}
    />
  );

  if (isCurrent) {
    const notDispatched = request.dispatch_status === "pending";
    const dispatchFailed = request.dispatch_status === "error" && !response;

    if (notDispatched) {
      footerActions = submitAction;
    } else if (dispatchFailed) {
      headerBanner = (
        <ResponseErrorBanner
          message={
            request.dispatch_error ||
            "Failed to submit to the payer. Please try resubmitting."
          }
        />
      );
      footerActions = retryAction;
    } else if (isValidation) {
      if (
        validationOutcome?.kind === "ok" &&
        afterCeValidationSatisfied &&
        !hasDemographicConflict
      ) {
        footerActions = (
          <ActionButton
            to={`coverages/new?purpose=auth-requirements&coverage_eligibility=${request.id}`}
            label="Check Auth Requirements"
            icon={<ShieldAlertIcon />}
          />
        );
      } else if (validationOutcome?.kind === "pending") {
        headerBanner = (
          <PendingResponseBanner message="Waiting for the payer to confirm policy status and wallet balance. Next steps appear once the response arrives." />
        );
      } else if (validationOutcome?.kind === "error") {
        headerBanner = (
          <ResponseErrorBanner message="The payer responded with an error. Try running coverage validation again." />
        );
        footerActions = retryAction;
      }
    } else if (isAuthRequirements) {
      if (!response) {
        headerBanner = (
          <PendingResponseBanner message="Waiting for the payer to return the documents and questionnaires required for pre-authorisation." />
        );
      } else if (response.outcome === "complete") {
        footerActions = (
          <>
            <ActionButton
              to={`coverages/new?purpose=auth-requirements&coverage_eligibility=${request.id}`}
              label="Add more items"
              icon={<PlusCircleIcon />}
              variant="outline"
            />
            <ActionButton
              to={buildClaimNewUrl({
                use: "preauthorization",
                coverageEligibilityId: request.id,
                ...standardClaimRedirectParams({
                  latestClaimId,
                  latestSuccessfulClaimId,
                }),
              })}
              label="Start Pre-Authorization"
              trailingIcon={<ArrowRightIcon />}
            />
          </>
        );
      } else if (response.outcome === "error") {
        headerBanner = (
          <ResponseErrorBanner message="The payer could not return the auth requirements. Try again or contact the payer." />
        );
        footerActions = retryAction;
      } else {
        // queued / partial — still waiting for finalised data
        headerBanner = (
          <PendingResponseBanner message="The payer is still preparing the auth requirements response." />
        );
      }
    } else if (response?.outcome === "error") {
      headerBanner = (
        <ResponseErrorBanner message="The payer responded with an error. Try the coverage eligibility check again." />
      );
      footerActions = retryAction;
    }
  }

  return (
    <CoverageEligibilityCard
      coverageEligibilityRequest={request}
      footerActions={footerActions}
      headerBanner={headerBanner}
    />
  );
};

interface ClaimTimelineCardProps extends BaseProps {
  claim: Claim;
  latestCoverageEligibilityId?: string;
  latestClaimId?: string;
  latestSuccessfulClaimId?: string;
  cancellablePreauthId?: string;
  encounterStatus: EncounterStatus;
  walletRemaining?: number | null;
}

export const ClaimTimelineCard: FC<ClaimTimelineCardProps> = ({
  claim,
  isCurrent,
  encounterId,
  latestCoverageEligibilityId,
  latestClaimId,
  latestSuccessfulClaimId,
  cancellablePreauthId,
  encounterStatus,
  walletRemaining = null,
}) => {
  const queryClient = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);

  const cancelMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: { reason_code?: Coding; description?: string };
    }) => apis.claim.cancel(id, body),
    onSuccess: () => {
      toast.success(
        claim.use === "preauthorization"
          ? "Pre-authorization cancelled"
          : "Claim cancelled",
      );
      queryClient.invalidateQueries({ queryKey: ["claims", encounterId] });
      setCancelOpen(false);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to cancel");
    },
  });

  const disputeMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: {
        reason_code?: Coding;
        description?: string;
        amount?: { value: number; currency: string };
        attachment?: InlineAttachment;
      };
    }) => apis.claim.reprocess(id, body),
    onSuccess: () => {
      toast.success("Dispute raised successfully");
      queryClient.invalidateQueries({ queryKey: ["claims", encounterId] });
      queryClient.invalidateQueries({ queryKey: ["tasks", claim.id] });
      setDisputeOpen(false);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to raise dispute");
    },
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => apis.claim.submit(id),
    onSuccess: (submitted) => {
      toast.success(
        isDischargeRequest(submitted)
          ? DISCHARGE_SENT_MESSAGE
          : claim.use === "preauthorization"
            ? "Pre-authorization submitted"
            : "Claim submitted",
      );
      queryClient.invalidateQueries({ queryKey: ["claims", encounterId] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit");
    },
  });

  const outcome = deriveClaimOutcome(claim);
  const isPreauth = claim.use === "preauthorization";
  const isDischarge = isDischargeRequest(claim);
  const isClaim = claim.use === "claim" && !isDischarge;
  const useLabel = isPreauth ? "Pre-Authorization" : "Claim";
  const isUnspecifiedOnly = isUnspecifiedProcedureOnly(claim.item ?? [], (it) =>
    isUnspecifiedProcedureCode(it.product_or_service?.code),
  );
  const dispatchStatus = claim.dispatch_status;

  // Nothing is adjudicated on a discharge, so it has no copay or shortfall.
  const copay = isDischarge ? null : getClaimCopay(claim, walletRemaining);
  const approvalShortfallPercent = isDischarge
    ? null
    : getApprovalShortfallPercent(claim);

  const { data: claimTasks } = useQuery({
    queryKey: ["tasks", claim.id],
    queryFn: () => apis.claim.tasks(claim.id),
    enabled: isCurrent && isClaim,
  });
  const hasReprocessRequest = (claimTasks?.results ?? []).some(
    (task) =>
      task.use_case === "reprocess_request" && task.dispatch_status !== "error",
  );

  const ceQueryParam = latestCoverageEligibilityId
    ? `&coverage_eligibility=${latestCoverageEligibilityId}`
    : "";

  const claimRedirectParams = standardClaimRedirectParams({
    latestClaimId,
    latestSuccessfulClaimId,
  });

  let primaryActions: ReactNode[] = [];
  let extraMenuItems: MenuItem[] = [];
  let headerBanner: ReactNode = null;

  const preauthCancelMenuItem: MenuItem | undefined =
    isPreauth &&
    outcome !== "cancelled" &&
    (isCurrent || claim.id === cancellablePreauthId)
      ? {
          label: "Cancel Pre-Authorization",
          icon: <BanIcon />,
          onClick: () => setCancelOpen(true),
          destructive: true,
        }
      : undefined;

  const preauthResponseExtras: MenuItem[] = [];
  if (isCurrent && isPreauth) {
    if (outcome !== "queried") {
      const enhancementModeParam = latestSuccessfulClaimId
        ? "&mode=enhancement"
        : "";
      if (!isUnspecifiedOnly) {
        preauthResponseExtras.push({
          label: "Update Items as Enhancement",
          icon: <PlusCircleIcon />,
          to: `coverages/new?purpose=auth-requirements${enhancementModeParam}${ceQueryParam}`,
        });
      }
      preauthResponseExtras.push({
        label: "Update Items as Resubmit",
        icon: <PlusCircleIcon />,
        to: `coverages/new?purpose=auth-requirements&mode=resubmit${ceQueryParam}`,
      });
    }
    if (preauthCancelMenuItem) {
      preauthResponseExtras.push(preauthCancelMenuItem);
    }
  }

  const submitAction = (
    <ActionButton
      key="submit"
      label={
        submitMutation.isPending
          ? "Submitting…"
          : isPreauth
            ? "Submit Pre-Authorization"
            : "Submit Claim"
      }
      icon={<SendIcon />}
      onClick={() => submitMutation.mutate(claim.id)}
      disabled={submitMutation.isPending}
    />
  );

  if (isCurrent && (isPreauth || isClaim || isDischarge)) {
    if (outcome === "cancelled") {
      if (isPreauth) {
        primaryActions = [
          <ActionButton
            key="raise-auth-requirements"
            to={`coverages/new?purpose=auth-requirements${ceQueryParam}`}
            label="Raise new Auth Requirements"
            icon={<ShieldAlertIcon />}
            variant="outline"
          />,
          <ActionButton
            key="raise-new"
            to={buildClaimNewUrl({
              use: "preauthorization",
              coverageEligibilityId: latestCoverageEligibilityId,
            })}
            label="Raise new Pre-Authorization"
            icon={<PlusCircleIcon />}
          />,
        ];
      }
    } else if (dispatchStatus === "pending") {
      primaryActions = [submitAction];
    } else if (dispatchStatus === "awaiting") {
      headerBanner = (
        <PendingResponseBanner
          message={
            isPreauth
              ? "Waiting for the payer to adjudicate this pre-authorisation."
              : isDischarge
                ? "Waiting for the payer to approve the discharge. The claim is raised automatically once it does."
                : "Waiting for the payer to adjudicate this claim."
          }
        />
      );
      if (preauthCancelMenuItem) {
        extraMenuItems = [preauthCancelMenuItem];
      }
    } else if (dispatchStatus === "error") {
      headerBanner = (
        <ResponseErrorBanner
          message={
            claim.dispatch_error ||
            "Failed to submit to the payer. Please try resubmitting."
          }
        />
      );
      primaryActions = [
        <ActionButton
          key="retry"
          to={buildClaimNewUrl({
            use: isPreauth ? "preauthorization" : "claim",
            coverageEligibilityId: latestCoverageEligibilityId,
            ...claimRedirectParams,
          })}
          label="Retry Again"
          icon={<RotateCwIcon />}
        />,
      ];
      if (isPreauth) {
        extraMenuItems = [...preauthResponseExtras];
      }
    } else {
      if (isPreauth) {
        if (outcome === "approved" || outcome === "partially-approved") {
          const patientDischarged = isEncounterDischarged(encounterStatus);
          primaryActions = [
            <ActionButton
              key="claim"
              to={buildClaimNewUrl({
                use: "claim",
                coverageEligibilityId: latestCoverageEligibilityId,
                ...claimRedirectParams,
              })}
              label="Proceed to Claim"
              trailingIcon={<ArrowRightIcon />}
              disabled={!patientDischarged}
              tooltip="The patient must be discharged before a claim can be raised."
            />,
          ];
          extraMenuItems = [
            ...(isUnspecifiedOnly
              ? []
              : [
                  {
                    label: `Update ${useLabel}`,
                    icon: <PlusCircleIcon />,
                    to: buildClaimNewUrl({
                      use: "preauthorization",
                      coverageEligibilityId: latestCoverageEligibilityId,
                      ...claimRedirectParams,
                    }),
                  },
                ]),
            ...preauthResponseExtras,
          ];
        } else if (outcome === "rejected" || outcome === "queried") {
          primaryActions = [
            <ActionButton
              key="resubmit"
              to={buildClaimNewUrl({
                use: "preauthorization",
                coverageEligibilityId: latestCoverageEligibilityId,
                ...claimRedirectParams,
              })}
              label={outcome === "queried" ? "Respond to Query" : "Resubmit"}
              icon={<RotateCwIcon />}
            />,
          ];
          extraMenuItems = [...preauthResponseExtras];
        } else {
          headerBanner = (
            <PendingResponseBanner message="The payer has acknowledged the request but has not yet returned a final adjudication." />
          );
          extraMenuItems = [...preauthResponseExtras];
        }
      } else if (isDischarge) {
        const claimFormUrl = buildClaimNewUrl({
          use: "claim",
          coverageEligibilityId: latestCoverageEligibilityId,
          ...claimRedirectParams,
        });
        if (outcome === "approved") {
          // The claim is raised with the approval; this is only reached when
          // that did not happen.
          primaryActions = [
            <ActionButton
              key="claim"
              to={claimFormUrl}
              label="Proceed to Claim"
              trailingIcon={<ArrowRightIcon />}
            />,
          ];
        } else if (outcome === "rejected" || outcome === "queried") {
          headerBanner = (
            <DischargeNotApprovedBanner
              queried={outcome === "queried"}
              note={claim.latest_response?.disposition}
            />
          );
          primaryActions = [
            <ActionButton
              key="resubmit"
              to={claimFormUrl}
              label={
                outcome === "queried"
                  ? "Respond to Query"
                  : "Resubmit Discharge"
              }
              icon={<RotateCwIcon />}
            />,
          ];
        } else {
          headerBanner = (
            <PendingResponseBanner message="The payer has acknowledged the discharge but has not yet answered it." />
          );
        }
      } else if (isClaim) {
        if (outcome === "approved") {
          primaryActions = [
            <Badge key="approved" variant="green" size="lg">
              <CheckCircle2Icon aria-hidden="true" />
              Claim Approved
            </Badge>,
          ];
        } else if (outcome === "partially-approved" || outcome === "rejected") {
          if (shouldOfferDispute(claim)) {
            primaryActions = [
              <ActionButton
                key="dispute"
                label="Dispute"
                icon={<AlertCircleIcon />}
                onClick={() => setDisputeOpen(true)}
                variant="outline"
                disabled={hasReprocessRequest}
                tooltip={
                  hasReprocessRequest
                    ? "A reprocess request has already been raised for this claim."
                    : undefined
                }
              />,
            ];
          }
        } else if (outcome === "queried") {
          primaryActions = [
            <ActionButton
              key="resubmit"
              to={buildClaimNewUrl({
                use: "claim",
                coverageEligibilityId: latestCoverageEligibilityId,
                ...claimRedirectParams,
              })}
              label="Respond to Query"
              icon={<RotateCwIcon />}
            />,
          ];
        } else {
          // outcome === "pending" under partial dispatch — wait.
          headerBanner = (
            <PendingResponseBanner message="The payer has acknowledged the claim but has not yet returned a final adjudication." />
          );
        }
      }
    }
  } else if (preauthCancelMenuItem) {
    extraMenuItems = [preauthCancelMenuItem];
  }

  const footerActions = (
    <>
      {extraMenuItems.length > 0 && <MoreActionsMenu items={extraMenuItems} />}
      {primaryActions}
    </>
  );

  return (
    <>
      <ClaimCard
        claim={claim}
        footerActions={footerActions}
        headerBanner={headerBanner}
        copay={copay}
        approvalShortfallPercent={approvalShortfallPercent}
      />
      <ReasonDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={isPreauth ? "Cancel Pre-Authorization" : "Cancel Claim"}
        description="Optionally choose an NDHM reason and add details. The cancellation will be sent to the payer."
        reasonLabel="Cancellation reason"
        descriptionLabel="Additional details"
        descriptionPlaceholder="e.g. Cancel pre-authorization — patient discharged early"
        submitLabel="Confirm cancellation"
        variant="destructive"
        reasonCodes={NDHM_CANCEL_REASON_CODES}
        loading={cancelMutation.isPending}
        onSubmit={(body) => cancelMutation.mutate({ id: claim.id, body })}
      />
      <ReasonDialog
        open={disputeOpen}
        onOpenChange={setDisputeOpen}
        title="Raise Dispute"
        description="Optionally choose an NDHM reason and add details so the payer can re-adjudicate."
        reasonLabel="Dispute reason"
        descriptionLabel="Additional details"
        descriptionPlaceholder="e.g. Procedure incorrectly rejected, supporting documents attached"
        submitLabel="Send dispute"
        reasonCodes={NDHM_REPROCESS_REASON_CODES}
        loading={disputeMutation.isPending}
        showAmount
        amountLabel="Disputed amount (₹)"
        defaultAmount={getReprocessDefaultAmount(claim)}
        showAttachment
        attachmentLabel="Supporting document"
        encounterId={encounterId}
        onSubmit={(body) => disputeMutation.mutate({ id: claim.id, body })}
      />
    </>
  );
};
