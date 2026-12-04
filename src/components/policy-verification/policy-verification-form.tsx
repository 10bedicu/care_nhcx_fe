import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import {
  Building2Icon,
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  HashIcon,
  type LucideIcon,
  MinusIcon,
  ScanLineIcon,
  SearchXIcon,
  SendIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserIcon,
  WalletIcon,
  XCircleIcon,
} from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FC, type ReactNode, useEffect, useMemo, useState } from "react";
import {
  PolicyIdentifierTab,
  PolicyLookupTabs,
} from "@/components/common/policy-lookup-tabs";
import { formatVerificationTimestamp, isValidationStale } from "./utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { AbhaNumber } from "@/types/abha_number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CoverageEligibilityRequest } from "@/types/coverage_eligibility";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineLoading } from "@/components/common/loading-spinner";
import { Patient } from "@/types/patient";
import { Policy } from "@/types/policy";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { VALIDATION_REUSE_WINDOW_HOURS } from "./constants";
import { apis } from "@/apis";
import { buildDemographicChecks } from "@/components/nhcx-encounter-tab/demographics";
import { deriveValidationOutcome } from "@/components/nhcx-encounter-tab/flow";
import { cn, formatCurrency } from "@/lib/utils";
import { resolvePmjayMemberId } from "@/components/nhcx-encounter-tab/flow-prerequisites";
import { toast } from "sonner";

export type PolicyVerificationContext = {
  scope: "patient";
  patientId: string;
  facilityId: string;
};

type SearchParams = {
  identifiertype: "AbhaNumber" | "MobileNo" | "MemberId";
  identifiervalue: string;
};

type PolicyVerificationFormProps = {
  context: PolicyVerificationContext;
  className?: string;
  /** When true, selecting a policy creates and submits verification in one step. */
  skipSaveForVerification?: boolean;
  /** Hide the card title when rendered inside a sheet/dialog. */
  embedded?: boolean;
};

function listQueryKey(context: PolicyVerificationContext) {
  return [
    "coverage-eligibility-requests",
    context.scope,
    context.patientId,
  ] as const;
}

function formatPolicyDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatPolicyPeriod(
  period?: { start?: string | null; end?: string | null } | null,
): string | null {
  if (!period) return null;
  const start = formatPolicyDate(period.start);
  const end = formatPolicyDate(period.end);
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  if (end) return `Until ${end}`;
  return null;
}

function buildCreatePayload(
  patientId: string,
  facilityId: string,
  policy: Policy,
) {
  return {
    status: "active" as const,
    priority: "normal" as const,
    purpose: ["validation" as const],
    facility: facilityId,
    patient: patientId,
    supporting_info: [],
    insurance: [{ sequence: 1, focal: true, policy }],
    item: [],
  };
}

function buildDiscoveryPayload(
  patientId: string,
  facilityId: string,
  policy: Policy,
) {
  return {
    status: "active" as const,
    priority: "normal" as const,
    purpose: ["discovery" as const],
    facility: facilityId,
    patient: patientId,
    supporting_info: [],
    insurance: [{ sequence: 1, focal: true, policy }],
    item: [],
  };
}

export const PolicyVerificationForm: FC<PolicyVerificationFormProps> = ({
  context,
  className,
  skipSaveForVerification = false,
  embedded = false,
}) => {
  const { patientId, facilityId } = context;
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<PolicyIdentifierTab>("abha");
  const [mobileInput, setMobileInput] = useState("");
  const [memberIdInput, setMemberIdInput] = useState("");
  const [searchParams, setSearchParams] = useState<SearchParams | null>(null);
  const [selectedPolicy, setSelectedPolicy] = useState<Policy | null>(null);
  const [verifyingPolicyKey, setVerifyingPolicyKey] = useState<string | null>(
    null,
  );
  const [activeDiscoveryId, setActiveDiscoveryId] = useState<string | null>(
    null,
  );

  const { data: abhaNumber, isFetching: isAbhaLoading } = useQuery({
    queryKey: ["abhaNumber", patientId],
    queryFn: () => apis.abhaNumber.get(patientId),
    enabled: !!patientId,
  });

  const { data: patient } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => apis.patient.get(patientId),
    enabled: !!patientId,
  });

  const { data: existingRequests, isLoading: isExistingLoading } = useQuery({
    queryKey: listQueryKey(context),
    queryFn: () =>
      apis.coverageEligibilityRequest.list({
        patient: patientId,
        purpose: "validation",
        ordering: "-created_date",
        unique_by_policy: true,
      }),
    enabled: !!patientId,
    refetchInterval: (query) => {
      const results = query.state.data?.results ?? [];
      return results.some(shouldPollForResponse) ? 5000 : false;
    },
  });

  const pmjayMemberId = patient ? resolvePmjayMemberId(patient) : undefined;

  useEffect(() => {
    if (abhaNumber?.mobile) {
      setMobileInput(abhaNumber.mobile);
    }
  }, [abhaNumber?.mobile]);

  useEffect(() => {
    if (pmjayMemberId) {
      setMemberIdInput(pmjayMemberId);
    }
  }, [pmjayMemberId]);

  useEffect(() => {
    if (activeTab === "abha" && abhaNumber?.abha_number) {
      setSearchParams({
        identifiertype: "AbhaNumber",
        identifiervalue: abhaNumber.abha_number.replace(/-/g, ""),
      });
    } else if (activeTab === "mobile" && abhaNumber?.mobile) {
      setSearchParams({
        identifiertype: "MobileNo",
        identifiervalue: abhaNumber.mobile,
      });
    } else if (activeTab !== "memberId") {
      setSearchParams(null);
    }
  }, [activeTab, abhaNumber]);

  const handleTabChange = (tab: PolicyIdentifierTab) => {
    setActiveTab(tab);
    setSearchParams(null);
  };

  const handleSearch = () => {
    if (activeTab === "mobile" && mobileInput) {
      setSearchParams({
        identifiertype: "MobileNo",
        identifiervalue: mobileInput,
      });
    } else if (activeTab === "memberId" && memberIdInput) {
      setSearchParams({
        identifiertype: "MemberId",
        identifiervalue: memberIdInput,
      });
    }
  };

  const {
    data: policies,
    isFetching: isPoliciesLoading,
    error: policiesError,
  } = useQuery({
    queryKey: ["policies", searchParams],
    queryFn: () => apis.gateway.policies(searchParams!),
    enabled: !!searchParams,
    retry: false,
  });

  const { data: activeDiscovery } = useQuery({
    queryKey: ["coverage-eligibility-discovery", activeDiscoveryId],
    queryFn: () => apis.coverageEligibilityRequest.get(activeDiscoveryId!),
    enabled: !!activeDiscoveryId,
    refetchInterval: (query) => {
      const request = query.state.data;
      return request && shouldPollForResponse(request) ? 5000 : false;
    },
  });

  const invalidateSavedRequests = () => {
    queryClient.invalidateQueries({ queryKey: listQueryKey(context) });
  };

  const { mutate: createRequest, isPending: isCreating } = useMutation({
    mutationFn: apis.coverageEligibilityRequest.create,
    onSuccess: () => {
      toast.success("Policy saved for coverage verification");
      setSelectedPolicy(null);
      invalidateSavedRequests();
    },
    onError: () => {
      toast.error("Failed to save policy for coverage verification");
    },
  });

  const { mutate: runDiscovery, isPending: isDiscovering } = useMutation({
    mutationFn: async (policy: Policy) => {
      const created = await apis.coverageEligibilityRequest.create(
        buildDiscoveryPayload(patientId, facilityId, policy),
      );
      await apis.coverageEligibilityRequest.check(created.id);
      return created;
    },
    onSuccess: (created) => {
      toast.success("Policy discovery submitted to payer");
      setActiveDiscoveryId(created.id);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to run policy discovery");
    },
  });

  const verifyPolicyInstantly = async (policy: Policy) => {
    const policyKey = `${policy.memberid}:${policy.payerid}:${policy.productid}`;
    setVerifyingPolicyKey(policyKey);
    try {
      const created = await apis.coverageEligibilityRequest.create(
        buildCreatePayload(patientId, facilityId, policy),
      );
      await apis.coverageEligibilityRequest.check(created.id);
      toast.success("Coverage verification submitted to payer");
      setSelectedPolicy(null);
      invalidateSavedRequests();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to verify policy with payer",
      );
    } finally {
      setVerifyingPolicyKey(null);
    }
  };

  const handlePolicySelect = (policy: Policy) => {
    if (skipSaveForVerification) {
      if (verifyingPolicyKey) return;
      void verifyPolicyInstantly(policy);
      return;
    }
    setSelectedPolicy(policy);
  };

  const handleSave = () => {
    if (!selectedPolicy) return;
    createRequest(buildCreatePayload(patientId, facilityId, selectedPolicy));
  };

  const pastVerifications = (existingRequests?.results ?? []).filter(
    (request) => {
      const isDraft = request.dispatch_status === "pending";
      const awaiting = isAwaitingResponse(request);
      const isOutdated = !isDraft && !awaiting && isValidationStale(request);
      return !isOutdated;
    },
  );

  const isVerifying = !!verifyingPolicyKey || isCreating;

  const lookupSection = (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">Verify a policy</h3>
        {skipSaveForVerification && (
          <p className="text-sm text-muted-foreground">
            Select a policy below to verify instantly with the payer.
          </p>
        )}
      </div>

      <PolicyLookupTabs
        abhaValue={abhaNumber?.abha_number ?? ""}
        mobileValue={mobileInput}
        memberIdValue={memberIdInput}
        onMobileChange={setMobileInput}
        onMemberIdChange={setMemberIdInput}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onSearch={handleSearch}
        isLoading={isPoliciesLoading || isAbhaLoading}
        onDiscover={(policy) => runDiscovery(policy)}
        isDiscovering={isDiscovering}
      />

      {(isPoliciesLoading || isExistingLoading) && (
        <InlineLoading label="Loading policies…" />
      )}

      {!!policies?.length && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {policies.map((policy, index) => (
            <SelectablePolicyCard
              key={`api-${index}`}
              policy={policy}
              isSelected={
                !skipSaveForVerification && selectedPolicy?.sno === policy.sno
              }
              isVerifying={
                verifyingPolicyKey ===
                `${policy.memberid}:${policy.payerid}:${policy.productid}`
              }
              disabled={isVerifying}
              instantVerify={skipSaveForVerification}
              onSelect={() => handlePolicySelect(policy)}
            />
          ))}
        </div>
      )}

      {!isPoliciesLoading && policiesError && (
        <Alert variant="destructive">
          <XCircleIcon aria-hidden="true" />
          <AlertDescription>
            {policiesError.message || "Failed to fetch policies"}
          </AlertDescription>
        </Alert>
      )}

      {!isPoliciesLoading &&
        !policiesError &&
        !!searchParams &&
        policies?.length === 0 && (
          <EmptyState
            icon={<SearchXIcon className="size-6 text-primary" />}
            title="No policies found"
          />
        )}

      {activeTab === "memberId" &&
        !isPoliciesLoading &&
        !!searchParams &&
        (!!policiesError || policies?.length === 0) && (
          <Alert>
            <AlertDescription>
              Can't find the policy with this member ID?
            </AlertDescription>
            <AlertAction>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleTabChange("manual")}
              >
                Search manually with a payer
              </Button>
            </AlertAction>
          </Alert>
        )}

      {!skipSaveForVerification && selectedPolicy && (
        <div className="flex justify-end">
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={handleSave}
            loading={isCreating}
          >
            {isCreating ? "Saving…" : "Save policy for verification"}
          </Button>
        </div>
      )}
    </section>
  );

  const historySection =
    pastVerifications.length > 0 ? (
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="text-base font-semibold">Previous verifications</h3>
          <p className="text-xs text-muted-foreground">
            Showing latest per policy
          </p>
        </div>
        {pastVerifications.map((request) => (
          <SavedVerificationCard
            key={request.id}
            request={request}
            patient={patient}
            abhaNumber={abhaNumber}
            onChanged={invalidateSavedRequests}
            skipSaveForVerification={skipSaveForVerification}
          />
        ))}
      </section>
    ) : null;

  const discoveryList = useMemo(
    () => (activeDiscovery ? [activeDiscovery] : []),
    [activeDiscovery],
  );
  const isDiscoveryAwaiting =
    (!!activeDiscoveryId && !activeDiscovery) ||
    discoveryList.some(isAwaitingResponse);
  const discoveryError = discoveryList.find(
    (request) =>
      !isAwaitingResponse(request) &&
      request.dispatch_status !== "pending" &&
      (request.latest_response?.outcome === "error" ||
        (request.dispatch_status === "error" && !request.latest_response)),
  );

  const discoveredPolicies = useMemo<Policy[]>(() => {
    const byKey = new Map<string, Policy>();
    for (const request of discoveryList) {
      const payerId =
        request.insurance?.[0]?.policy?.payerid ??
        request.insurer?.participant_code ??
        "";
      for (const entry of request.latest_response?.insurances ?? []) {
        const memberId = entry.pmjay_id;
        if (!memberId) continue;
        const sno = entry.coverage_id ?? `${memberId}:${payerId}`;
        const key =
          entry.coverage_id ??
          `${memberId}:${payerId}:${entry.national_health_id ?? ""}`;
        if (byKey.has(key)) continue;
        byKey.set(key, {
          sno,
          abhanumber: entry.abha_id ?? "",
          mobilenumber: "",
          memberid: memberId,
          payerid: payerId,
          productid: entry.national_health_id ?? "",
          productname: entry.plan_name ?? entry.national_health_id ?? "Policy",
          processingid: payerId,
          policy_period: entry.policy_period ?? null,
        });
      }
    }
    return Array.from(byKey.values());
  }, [discoveryList]);

  const discoverySection = activeDiscoveryId ? (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-base font-semibold">Discovered policies</h3>
        {skipSaveForVerification && discoveredPolicies.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Select a policy to verify
          </p>
        )}
      </div>

      {isDiscoveryAwaiting && discoveredPolicies.length === 0 && (
        <InlineLoading label="Discovering policies with the payer…" />
      )}

      {!isDiscoveryAwaiting &&
        discoveredPolicies.length === 0 &&
        (discoveryError ? (
          <Alert variant="destructive">
            <XCircleIcon aria-hidden="true" />
            <AlertDescription>
              {discoveryError.dispatch_error ||
                "The payer could not process the discovery request."}
            </AlertDescription>
          </Alert>
        ) : (
          <EmptyState
            icon={<SearchXIcon className="size-6 text-primary" />}
            title="No policies were discovered."
          />
        ))}

      {discoveredPolicies.length > 0 && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {discoveredPolicies.map((policy) => (
            <SelectablePolicyCard
              key={policy.sno}
              policy={policy}
              isSelected={
                !skipSaveForVerification && selectedPolicy?.sno === policy.sno
              }
              isVerifying={
                verifyingPolicyKey ===
                `${policy.memberid}:${policy.payerid}:${policy.productid}`
              }
              disabled={isVerifying}
              instantVerify={skipSaveForVerification}
              onSelect={() => handlePolicySelect(policy)}
            />
          ))}
        </div>
      )}
    </section>
  ) : null;

  const body = (
    <div className="flex min-w-0 flex-col gap-6">
      {lookupSection}
      {discoverySection && (
        <>
          <Separator />
          {discoverySection}
        </>
      )}
      {historySection && (
        <>
          <Separator />
          {historySection}
        </>
      )}
    </div>
  );

  if (embedded) {
    return <div className={className}>{body}</div>;
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Policy Verification</CardTitle>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
};

/** True while a dispatched request is still awaiting a usable payer response. */
function isAwaitingResponse(request: CoverageEligibilityRequest): boolean {
  if (request.dispatch_status === "pending") return false;
  const response = request.latest_response;
  if (!response) return true;
  return response.outcome === "queued" || response.outcome === "partial";
}

const AWAITING_RESPONSE_POLL_TIMEOUT_MS = 5 * 60 * 1000;

function shouldPollForResponse(request: CoverageEligibilityRequest): boolean {
  if (!isAwaitingResponse(request)) return false;
  const dispatchedAt = new Date(
    request.dispatched_at ?? request.created_date,
  ).getTime();
  return Date.now() - dispatchedAt < AWAITING_RESPONSE_POLL_TIMEOUT_MS;
}

type SavedVerificationCardProps = {
  request: CoverageEligibilityRequest;
  patient?: Patient;
  abhaNumber?: AbhaNumber;
  onChanged: () => void;
  skipSaveForVerification?: boolean;
};

const SavedVerificationCard: FC<SavedVerificationCardProps> = ({
  request,
  patient,
  abhaNumber,
  onChanged,
  skipSaveForVerification = false,
}) => {
  const focal =
    request.insurance.find((i) => i.focal) ?? request.insurance[0];
  const policyName = focal?.policy.productname ?? "Policy";

  const isDraft = request.dispatch_status === "pending";
  const awaiting = isAwaitingResponse(request);
  const outcome = deriveValidationOutcome(request);
  const response = request.latest_response;
  const primary =
    response?.insurances?.find((e) => e.is_primary) ??
    response?.insurances?.[0];
  const stale = !isDraft && !awaiting && isValidationStale(request);
  const verifiedAtLabel = formatVerificationTimestamp(request);

  const { mutate: submit, isPending: isSubmitting } = useMutation({
    mutationFn: () => apis.coverageEligibilityRequest.check(request.id),
    onSuccess: () => {
      toast.success("Coverage check submitted to payer");
      onChanged();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit coverage check");
    },
  });

  const { mutate: remove, isPending: isRemoving } = useMutation({
    mutationFn: () => apis.coverageEligibilityRequest.remove(request.id),
    onSuccess: () => {
      toast.success("Policy removed");
      onChanged();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to remove policy");
    },
  });

  const balance =
    primary?.balance
      ? primary.balance.allowed.value - primary.balance.used.value
      : null;
  const demographicChecks =
    primary && (response?.outcome === "complete" || response?.outcome === "partial")
      ? buildDemographicChecks(primary, patient, abhaNumber)
      : [];

  return (
    <Card
      size="sm"
      className={cn("min-w-0", stale && "border-dashed bg-muted/50")}
    >
      <CardHeader className="gap-x-3">
        <CardTitle className="flex min-w-0 items-center gap-2">
          <ShieldCheckIcon
            className={cn(
              "size-4 shrink-0",
              stale ? "text-muted-foreground" : "text-primary",
            )}
            aria-hidden="true"
          />
          <span className="truncate">{policyName}</span>
        </CardTitle>
        {!isDraft && (
          <CardDescription className="flex items-center gap-1.5 text-xs">
            <ClockIcon className="size-3 shrink-0" aria-hidden="true" />
            {awaiting ? "Submitted" : "Verified"} {verifiedAtLabel}
          </CardDescription>
        )}
        <CardAction className="flex flex-col items-end gap-1">
          {stale && <Badge variant="secondary">Outdated</Badge>}
          {isDraft ? (
            <Badge variant="secondary">Not submitted</Badge>
          ) : awaiting ? (
            <Badge variant="amber">Awaiting response</Badge>
          ) : (
            <Badge
              variant={
                stale ? "secondary" : outcome.kind === "ok" ? "green" : "amber"
              }
            >
              {outcome.kind === "ok" ? "Verified" : "Attention"}
            </Badge>
          )}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3 empty:hidden">
        {stale && (
          <p className="text-xs text-muted-foreground">
            This result is older than {VALIDATION_REUSE_WINDOW_HOURS} hours and
            cannot be reused for claims. Verify the policy again above.
          </p>
        )}

        {isDraft && !skipSaveForVerification && (
          <>
            <p className="text-xs text-muted-foreground">
              Saved but not yet submitted. Submit to confirm the wallet balance
              and verify the patient's demographic details with the payer.
            </p>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => remove()}
                disabled={isSubmitting || isRemoving}
                loading={isRemoving}
              >
                {!isRemoving && <Trash2Icon aria-hidden="true" />}
                Remove
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => submit()}
                disabled={isSubmitting || isRemoving}
                loading={isSubmitting}
              >
                {!isSubmitting && <SendIcon aria-hidden="true" />}
                {isSubmitting ? "Submitting…" : "Submit & verify"}
              </Button>
            </div>
          </>
        )}

        {!isDraft && awaiting && (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Spinner className="shrink-0" />
            Waiting for the payer to confirm policy status, wallet balance and
            patient details.
          </p>
        )}

        {!isDraft && !awaiting && outcome.kind === "error" && (
          <Alert variant="destructive">
            <XCircleIcon aria-hidden="true" />
            <AlertDescription>
              {request.dispatch_error ||
                "The payer could not process this request. Try verifying again above."}
            </AlertDescription>
          </Alert>
        )}

        {!isDraft && !awaiting && primary && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 rounded-md bg-muted px-3 py-2">
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <WalletIcon className="size-4 shrink-0" aria-hidden="true" />
                Wallet balance
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {balance !== null ? formatCurrency(balance) : "Not provided"}
              </span>
            </div>

            {primary.inforce === false && (
              <Alert variant="destructive">
                <XCircleIcon aria-hidden="true" />
                <AlertDescription>
                  Policy is not active for this patient.
                </AlertDescription>
              </Alert>
            )}

            {demographicChecks.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <UserIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  Demographic check
                </p>
                <div className="divide-y divide-border rounded-md border text-sm">
                  {demographicChecks.map((check) => (
                    <div
                      key={check.label}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <span className="shrink-0 text-muted-foreground">
                        {check.label}
                      </span>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="text-right font-medium wrap-anywhere">
                          {check.received}
                        </span>
                        {check.status === "match" ? (
                          <CheckCircle2Icon
                            className="size-4 shrink-0 text-green-600"
                            role="img"
                            aria-label="Match"
                          />
                        ) : check.status === "mismatch" ? (
                          <XCircleIcon
                            className="size-4 shrink-0 text-destructive"
                            role="img"
                            aria-label="Mismatch"
                          />
                        ) : (
                          <MinusIcon
                            className="size-4 shrink-0 text-muted-foreground"
                            role="img"
                            aria-label="Unknown"
                          />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

type SelectablePolicyCardProps = {
  policy: Policy;
  isSelected: boolean;
  isVerifying?: boolean;
  disabled?: boolean;
  instantVerify?: boolean;
  onSelect: () => void;
};

const PolicyDetail = ({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}) => (
  <span className="flex min-w-0 items-center gap-2">
    <Icon
      className="size-4 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
    <span className="flex min-w-0 flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium wrap-anywhere">{value}</span>
    </span>
  </span>
);

// The whole card is the control, so it is a `button`; its content is phrasing
// content (`span`s) only.
const SelectablePolicyCard = ({
  policy,
  isSelected,
  isVerifying = false,
  disabled = false,
  instantVerify = false,
  onSelect,
}: SelectablePolicyCardProps) => {
  const policyPeriod = formatPolicyPeriod(policy.policy_period);

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled && !isVerifying}
      aria-pressed={instantVerify ? undefined : isSelected}
      aria-busy={isVerifying || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 text-left text-sm shadow-xs outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        isSelected && "border-primary bg-primary/10 hover:bg-primary/10",
        isVerifying && "border-primary/30 bg-primary/10 hover:bg-primary/10",
      )}
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">
            {policy.productname}
          </span>
          {instantVerify && !isVerifying && (
            <span className="text-xs text-muted-foreground">Tap to verify</span>
          )}
        </span>
        {isVerifying ? (
          <Spinner className="mt-0.5 shrink-0 text-primary" />
        ) : isSelected ? (
          <CheckCircle2Icon
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
        ) : instantVerify ? (
          <ShieldCheckIcon
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        ) : null}
      </span>

      <span className="grid min-w-0 grid-cols-2 gap-3">
        <PolicyDetail icon={HashIcon} label="S.No" value={policy.sno} />
        <PolicyDetail
          icon={ScanLineIcon}
          label="Product ID"
          value={policy.productid}
        />
        <PolicyDetail
          icon={UserIcon}
          label="Member ID"
          value={policy.memberid}
        />
        <PolicyDetail
          icon={Building2Icon}
          label="Payer ID"
          value={policy.payerid}
        />
      </span>

      {policyPeriod && (
        <span className="flex min-w-0 items-center gap-2 border-t pt-3 text-xs">
          <CalendarIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="text-muted-foreground">Valid</span>
          <span className="truncate font-medium">{policyPeriod}</span>
        </span>
      )}
    </button>
  );
};
