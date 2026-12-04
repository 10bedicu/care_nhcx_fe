import {
  CoverageEligibilityRequest,
  CoverageEligibilityRequestPurposeChoice,
  InsuranceEntry,
} from "@/types/coverage_eligibility";
import { FlowAnchor, PrerequisitePhase } from "./flow-prerequisites";

import { Claim } from "@/types/claim";
import { EncounterStatus } from "@/types/encounter";

export const CLAIM_ELIGIBLE_ENCOUNTER_STATUSES: EncounterStatus[] = [
  EncounterStatus.DISCHARGED,
  EncounterStatus.COMPLETED,
];

export function isEncounterDischarged(status: EncounterStatus): boolean {
  return CLAIM_ELIGIBLE_ENCOUNTER_STATUSES.includes(status);
}

export type ValidationOutcome =
  | { kind: "pending" }
  | { kind: "error" }
  | { kind: "ok" }
  | { kind: "policy-inactive"; message: string }
  | { kind: "no-balance"; message: string };

export function deriveValidationOutcome(
  request: CoverageEligibilityRequest,
): ValidationOutcome {
  const response = request.latest_response;
  if (!response) return { kind: "pending" };
  if (response.outcome === "error") return { kind: "error" };
  if (response.outcome === "queued" || response.outcome === "partial")
    return { kind: "pending" };

  const insurances = response.insurances ?? [];
  if (insurances.length === 0) return { kind: "pending" };

  const primary = insurances.find((e) => e.is_primary) ?? insurances[0];

  if (primary.inforce === false) {
    return {
      kind: "policy-inactive",
      message:
        "Policy is not active for this patient. No further actions can be performed.",
    };
  }

  const wallet = getFamilyWallet(insurances);
  if (wallet && wallet.remaining <= 0) {
    return {
      kind: "no-balance",
      message:
        "Wallet balance is exhausted for this patient. No further actions can be performed.",
    };
  }

  return { kind: "ok" };
}

export function hasValidationPurpose(
  request: CoverageEligibilityRequest,
): boolean {
  return request.purpose.includes("validation");
}

export function isAwaitingResponse(
  request: CoverageEligibilityRequest,
): boolean {
  if (request.dispatch_status === "pending") return false;
  const response = request.latest_response;
  if (!response) return true;
  return response.outcome === "queued" || response.outcome === "partial";
}

export function hasAuthRequirementsPurpose(
  request: CoverageEligibilityRequest,
): boolean {
  return request.purpose.includes("auth-requirements");
}

export function isPrimaryPurpose(
  request: CoverageEligibilityRequest,
  purpose: CoverageEligibilityRequestPurposeChoice,
): boolean {
  return request.purpose.length === 1 && request.purpose[0] === purpose;
}

export type ClaimOutcome =
  | "pending"
  | "approved"
  | "partially-approved"
  | "rejected"
  | "queried"
  | "cancelled";

const DISCHARGE_REQUEST_WORKFLOWS = ["14", "141"];

const DISCHARGE_ANSWERS: Record<string, ClaimOutcome> = {
  "261": "approved",
  "262": "rejected",
  "263": "queried",
};

/**
 * A claim that went to the payer as the discharge. The payer takes a case's
 * first claim only once it has approved the discharge, so the first claim
 * goes out as one and the claim itself is raised from the approved discharge.
 */
export function isDischargeRequest(claim: Claim): boolean {
  return DISCHARGE_REQUEST_WORKFLOWS.includes(claim.workflow_code ?? "");
}

export const DISCHARGE_SENT_MESSAGE =
  "Discharge sent. The claim is raised once the payer approves it.";

function adjudicationStatusCode(
  response: Claim["latest_response"],
): string | undefined {
  const statusEntry = response?.adjudication?.find(
    (a) => a.category?.coding?.[0]?.code === "status",
  );
  return statusEntry?.reason?.coding?.[0]?.code?.toLowerCase();
}

/** True when the payer returned a usable adjudication response (not a dispatch/submission failure). */
export function hasSuccessfulPayerResponse(claim: Claim): boolean {
  if (claim.dispatch_status === "error") return false;
  const response = claim.latest_response;
  if (!response) return false;
  if (response.outcome === "error") return false;
  return true;
}

function sortClaimsByCreatedDesc(claims: Claim[]): Claim[] {
  return claims
    .slice()
    .sort(
      (a, b) =>
        new Date(b.created_date).getTime() - new Date(a.created_date).getTime(),
    );
}

export function findLatestClaim(claims: Claim[]): Claim | undefined {
  return sortClaimsByCreatedDesc(claims)[0];
}

/**
 * The claim a new submission relates to. A discharge is skipped: what follows
 * it is still the case's first claim, which relates to the pre-authorisation.
 */
export function findLatestClaimWithSuccessfulResponse(
  claims: Claim[],
): Claim | undefined {
  return sortClaimsByCreatedDesc(claims).find(
    (claim) =>
      claim.status !== "cancelled" &&
      !isDischargeRequest(claim) &&
      hasSuccessfulPayerResponse(claim),
  );
}

/**
 * The pre-authorisation that can still be cancelled, if any: the latest one the
 * payer holds, until the payer accepts a claim raised after it (approved,
 * acknowledged or rejected). Failed claim submissions and discharges do not
 * count, so every later claim is checked rather than only the most recent one.
 */
export function findCancellablePreauth(claims: Claim[]): Claim | undefined {
  for (const claim of sortClaimsByCreatedDesc(claims)) {
    if (claim.use === "claim") {
      if (!isDischargeRequest(claim) && hasSuccessfulPayerResponse(claim)) {
        return undefined;
      }
      continue;
    }
    if (claim.use !== "preauthorization") continue;
    if (claim.status === "cancelled") return undefined;
    if (
      claim.dispatch_status === "awaiting" ||
      hasSuccessfulPayerResponse(claim)
    ) {
      return claim;
    }
  }
  return undefined;
}

export function deriveClaimOutcome(claim: Claim): ClaimOutcome {
  if (claim.status === "cancelled") return "cancelled";

  const response = claim.latest_response;
  if (!response) return "pending";

  const adjCode = adjudicationStatusCode(response);

  // The answer to a discharge approves no amount, so it is read off the
  // payer's workflow code rather than refined by amounts.
  if (isDischargeRequest(claim)) {
    const answer = DISCHARGE_ANSWERS[response.workflow_code ?? ""];
    if (answer) return answer;
    if (
      adjCode === "approved" ||
      adjCode === "queried" ||
      adjCode === "rejected"
    ) {
      return adjCode;
    }
    return "pending";
  }

  // "approved" reason — refine by comparing requested vs approved amounts.
  if (adjCode === "approved") {
    const totalRequested = getRequestedTotal(claim);
    const totalApproved = getApprovedTotal(claim);

    if (totalApproved === 0) return "rejected";
    if (totalApproved < totalRequested) return "partially-approved";
    return "approved";
  }

  if (adjCode?.includes("partial")) {
    return "partially-approved";
  }
  if (adjCode === "queried") return "queried";
  if (adjCode === "rejected") return "rejected";

  // outcome === "queued" means the payer has acknowledged but not yet
  // adjudicated — treat as still pending, not queried.
  if (response.outcome === "queued") return "pending";

  // Amount-based fallback when adjudication has no recognised status reason.
  const totalRequested = getRequestedTotal(claim);
  const totalApproved = getApprovedTotal(claim);

  if (totalApproved === 0) return "rejected";
  if (totalApproved >= totalRequested) return "approved";
  return "partially-approved";
}

function sumItemAdjudicationByCode(
  response: Claim["latest_response"],
  code: string,
): number {
  return (
    response?.item?.reduce((sum, item) => {
      const entry = item.adjudication?.find(
        (a) => a.category?.coding?.[0]?.code === code,
      );
      return sum + (entry?.amount?.value ?? 0);
    }, 0) ?? 0
  );
}

function getResponseTotal(
  response: Claim["latest_response"],
  code: string,
): number | null {
  const entry = response?.total?.find(
    (t) => t.category?.coding?.[0]?.code === code,
  );
  return entry?.amount?.value ?? null;
}

/**
 * Amount requested by the provider. Prefers the payer's echoed
 * `total[submitted]`, then the per-item submitted adjudication sum, and
 * finally the local claim line math (unit_price × quantity).
 */
export function getRequestedTotal(claim: Claim): number {
  const response = claim.latest_response;
  const fromTotal = getResponseTotal(response, "submitted");
  if (fromTotal !== null) return fromTotal;

  const fromItems = sumItemAdjudicationByCode(response, "submitted");
  if (fromItems > 0) return fromItems;

  return (
    claim.item?.reduce(
      (sum, item) => sum + item.unit_price * item.quantity.value,
      0,
    ) ?? 0
  );
}

/**
 * Amount approved (payable) by the payer. Prefers the response-level
 * `total[benefit]` (the amount the payer will actually pay), then
 * `total[eligible]`, then per-item `eligible` adjudication sums.
 */
function getApprovedTotal(claim: Claim): number {
  const response = claim.latest_response;

  const benefit = getResponseTotal(response, "benefit");
  if (benefit !== null) return benefit;

  const eligible = getResponseTotal(response, "eligible");
  if (eligible !== null) return eligible;

  return sumItemAdjudicationByCode(response, "eligible");
}

/**
 * Default amount to prefill when raising a reprocess/dispute: the shortfall
 * between what the provider requested and what the payer approved
 * (`requested − approved`), clamped at zero.
 */
export function getReprocessDefaultAmount(claim: Claim): number {
  const shortfall = getRequestedTotal(claim) - getApprovedTotal(claim);
  return shortfall > 0 ? Math.round(shortfall * 100) / 100 : 0;
}

export type TimelineRecord =
  | { kind: "ce"; record: CoverageEligibilityRequest; createdAt: number }
  | { kind: "claim"; record: Claim; createdAt: number }
  | {
      kind: "prerequisites-gate";
      anchor: FlowAnchor;
      phase: PrerequisitePhase;
      createdAt: number;
    };

export type BuildTimelineOptions = {
  /** When false, inserts an after-CE-validation gate below the latest successful validation card. */
  afterCeValidationSatisfied?: boolean;
};

export function buildTimeline(
  coverages: CoverageEligibilityRequest[],
  claims: Claim[],
  options: BuildTimelineOptions = {},
): TimelineRecord[] {
  const { afterCeValidationSatisfied = true } = options;

  const records: TimelineRecord[] = [
    ...coverages.map<TimelineRecord>((record) => ({
      kind: "ce",
      record,
      createdAt: new Date(record.created_date).getTime(),
    })),
    ...claims.map<TimelineRecord>((record) => ({
      kind: "claim",
      record,
      createdAt: new Date(record.created_date).getTime(),
    })),
  ];

  const sorted = records.sort((a, b) => b.createdAt - a.createdAt);

  if (afterCeValidationSatisfied) {
    return sorted;
  }

  const latestValidationCe = coverages
    .filter(hasValidationPurpose)
    .slice()
    .sort(
      (a, b) =>
        new Date(b.created_date).getTime() - new Date(a.created_date).getTime(),
    )[0];

  if (
    !latestValidationCe ||
    deriveValidationOutcome(latestValidationCe).kind !== "ok"
  ) {
    return sorted;
  }

  const validationCreatedAt = new Date(
    latestValidationCe.created_date,
  ).getTime();
  const gateEntry: TimelineRecord = {
    kind: "prerequisites-gate",
    anchor: "ce-validation",
    phase: "after",
    createdAt: validationCreatedAt - 1,
  };

  const validationIndex = sorted.findIndex(
    (entry) => entry.kind === "ce" && entry.record.id === latestValidationCe.id,
  );

  if (validationIndex === -1) {
    return sorted;
  }

  const withGate = [...sorted];
  withGate.splice(validationIndex + 1, 0, gateEntry);
  return withGate;
}

export function isLatestRecord(
  timeline: TimelineRecord[],
  target: TimelineRecord,
): boolean {
  if (timeline.length === 0) return false;

  const latestActionable = timeline.find(
    (entry) => entry.kind === "ce" || entry.kind === "claim",
  );
  if (!latestActionable) return false;

  if (target.kind !== latestActionable.kind) return false;
  if (target.kind === "ce" && latestActionable.kind === "ce") {
    return target.record.id === latestActionable.record.id;
  }
  if (target.kind === "claim" && latestActionable.kind === "claim") {
    return target.record.id === latestActionable.record.id;
  }
  return false;
}

export const DISPUTE_SHORTFALL_THRESHOLD_PERCENT = 0;

export type FamilyWallet = {
  allowed: number;
  used: number;
  remaining: number;
};

export function getFamilyWallet(
  insurances: InsuranceEntry[] | null | undefined,
): FamilyWallet | null {
  const entries = insurances ?? [];
  const primary = entries.find((e) => e.is_primary) ?? entries[0];
  if (!primary?.balance) return null;

  const reportedUsed = entries
    .filter((entry) => entry.balance)
    .map((entry) => entry.balance?.used.value ?? 0);

  const usedIsFamilyTotal =
    reportedUsed.length > 0 &&
    reportedUsed.every((value) => value === reportedUsed[0]);

  const used = usedIsFamilyTotal
    ? reportedUsed[0]
    : reportedUsed.reduce((sum, value) => sum + value, 0);
  const allowed = primary.balance.allowed.value ?? 0;

  return {
    allowed,
    used,
    remaining: allowed - used,
  };
}

export function getWalletRemaining(
  request: CoverageEligibilityRequest | undefined,
): number | null {
  return (
    getFamilyWallet(request?.latest_response?.insurances)?.remaining ?? null
  );
}

export function getClaimCopay(
  claim: Claim,
  walletRemaining: number | null,
): number | null {
  if (walletRemaining === null) return null;
  const submitted = getRequestedTotal(claim);
  const copay = submitted - walletRemaining;
  return copay > 0 ? Math.round(copay * 100) / 100 : 0;
}

export function getApprovalShortfallPercent(claim: Claim): number | null {
  if (!hasSuccessfulPayerResponse(claim)) return null;

  const submitted = getRequestedTotal(claim);
  if (submitted <= 0) return null;

  const approved = getApprovedTotal(claim);
  const shortfall = submitted - approved;
  if (shortfall <= 0) return 0;

  return (shortfall / submitted) * 100;
}

export function shouldOfferDispute(claim: Claim): boolean {
  const outcome = deriveClaimOutcome(claim);
  if (outcome === "rejected") return true;
  if (outcome === "partially-approved") {
    const shortfallPercent = getApprovalShortfallPercent(claim);
    return (
      shortfallPercent !== null &&
      shortfallPercent > DISPUTE_SHORTFALL_THRESHOLD_PERCENT
    );
  }
  return false;
}
