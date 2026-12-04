import {
  AlertCircleIcon,
  AlertTriangleIcon,
  BanIcon,
  CalendarIcon,
  CheckCircle2Icon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClipboardIcon,
  ClipboardListIcon,
  ClockIcon,
  FileIcon,
  FileTextIcon,
  InfoIcon,
  SendIcon,
  ShieldCheckIcon,
  UserIcon,
  WalletIcon,
  XCircleIcon,
} from "lucide-react";
import {
  Card,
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
  CoverageEligibilityRequest,
  CoverageEligibilityRequestPriorityChoice,
  CoverageEligibilityRequestPurposeChoice,
  EligibilityProcedure,
  InsuranceEntry,
} from "@/types/coverage_eligibility";
import { getFamilyWallet } from "@/components/nhcx-encounter-tab/flow";
import { FC, ReactNode, useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { pickFocalPolicy, useFocalPlanId } from "@/hooks/use-plan-id";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Policy } from "@/types/policy";
import { Separator } from "@/components/ui/separator";
import { apis } from "@/apis";
import { useQuery } from "@tanstack/react-query";

const PURPOSE_LABEL: Record<CoverageEligibilityRequestPurposeChoice, string> =
  {
    discovery: "Discovery",
    validation: "Coverage Balance",
    benefits: "Benefits",
    "auth-requirements": "Pre-Authorization Requirements",
  };

const PURPOSE_DESCRIPTION: Record<
  CoverageEligibilityRequestPurposeChoice,
  string
> = {
  discovery: "Who is covered?",
  validation: "What is the wallet balance?",
  benefits: "Is this procedure covered?",
  "auth-requirements": "What is needed for pre-authorization?",
};

function formatPurposeTitle(purposes: CoverageEligibilityRequestPurposeChoice[]) {
  return purposes.map((p) => PURPOSE_LABEL[p]).join(" & ");
}

type CardStatus =
  | "not-submitted"
  | "pending"
  | "processing"
  | "partial"
  | "completed"
  | "error"
  | "dispatch-error";

function deriveStatus(request: CoverageEligibilityRequest): CardStatus {
  switch (request.dispatch_status) {
    case "pending":
      return "not-submitted";
    case "awaiting":
      return "processing";
    case "partial":
      return "partial";
    case "error":
      return "dispatch-error";
    case "complete":
      break; // fall through to response-based logic
  }
  // Backward compat (no dispatch_status) or dispatch_status === "complete"
  if (!request.latest_response) return "pending";
  const { outcome } = request.latest_response;
  if (outcome === "complete") return "completed";
  if (outcome === "error") return "error";
  return "processing";
}

function StatusIcon({
  status,
  className,
}: {
  status: CardStatus;
  className?: string;
}) {
  switch (status) {
    case "completed":
      return <CheckCircleIcon className={className} aria-hidden="true" />;
    case "error":
    case "dispatch-error":
      return <XCircleIcon className={className} aria-hidden="true" />;
    case "partial":
    case "processing":
    case "not-submitted":
    case "pending":
      return <ClockIcon className={className} aria-hidden="true" />;
  }
}

const STATUS_LABEL: Record<CardStatus, string> = {
  "not-submitted": "Not Submitted",
  completed: "Completed",
  error: "Error",
  "dispatch-error": "Submission Failed",
  processing: "Processing",
  partial: "Partially Processed",
  pending: "Pending",
};

const STATUS_BADGE_VARIANT: Record<CardStatus, BadgeVariant> = {
  "not-submitted": "secondary",
  completed: "green",
  error: "destructive",
  "dispatch-error": "destructive",
  processing: "blue",
  partial: "amber",
  pending: "amber",
};

const PRIORITY_BADGE_VARIANT: Record<
  CoverageEligibilityRequestPriorityChoice,
  BadgeVariant
> = {
  stat: "destructive",
  normal: "blue",
  deferred: "secondary",
};

function DispositionBanner({
  disposition,
  inforce,
}: {
  disposition: string | null;
  inforce?: boolean;
}) {
  if (!disposition) return null;
  const isActive = inforce !== false;
  return (
    <Alert variant={isActive ? "success" : "destructive"}>
      {isActive ? (
        <CheckCircle2Icon aria-hidden="true" />
      ) : (
        <AlertCircleIcon aria-hidden="true" />
      )}
      <AlertTitle>{disposition}</AlertTitle>
    </Alert>
  );
}

function InforceChip({ inforce }: { inforce: boolean }) {
  return (
    <Badge variant={inforce ? "green" : "destructive"}>
      {inforce ? "Active" : "Inactive"}
    </Badge>
  );
}

function MemberCard({
  entry,
  showBalance = false,
}: {
  entry: InsuranceEntry;
  showBalance?: boolean;
}) {
  const remaining =
    entry.balance
      ? entry.balance.allowed.value - entry.balance.used.value
      : null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-4",
        entry.is_primary && "border-primary/40"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
            <UserIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold">
                {entry.name ?? "Unknown Name"}
              </span>
              {entry.is_primary && (
                <Badge variant="blue" size="sm">
                  Patient
                </Badge>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {entry.gender && (
                <span className="capitalize">{entry.gender}</span>
              )}
              {entry.dob && (
                <span>DOB: {formatDate(entry.dob)}</span>
              )}
            </div>
          </div>
        </div>
        <InforceChip inforce={entry.inforce} />
      </div>

      {!entry.inforce && (
        <Alert variant="warning" className="px-3 py-2">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertDescription>
            Policy is not active for this member
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">PMJAY ID</p>
          <p className="truncate font-mono text-sm font-medium">
            {entry.pmjay_id}
          </p>
        </div>
        {entry.abha_id && (
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">ABHA ID</p>
            <p className="truncate font-mono text-sm font-medium">
              {entry.abha_id}
            </p>
          </div>
        )}
      </div>

      {(entry.plan_name || entry.plan_id) && (
        <>
          <Separator />
          <div className="flex items-start gap-2">
            <ShieldCheckIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              {entry.plan_name && (
                <p className="text-sm font-medium">{entry.plan_name}</p>
              )}
              {entry.plan_id && (
                <p className="font-mono text-xs text-muted-foreground">
                  {entry.plan_id}
                </p>
              )}
              {entry.policy_period && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <CalendarIcon className="size-3" aria-hidden="true" />
                  {formatDate(entry.policy_period.start)} →{" "}
                  {formatDate(entry.policy_period.end)}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* balance (validation only) */}
      {showBalance && entry.balance && (
        <>
          <Separator />
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <WalletIcon className="size-3.5" aria-hidden="true" />
              <span>Balance</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 rounded-md bg-muted p-2 text-center">
                <p className="text-xs text-muted-foreground">Allowed</p>
                <p className="text-sm font-semibold wrap-anywhere">
                  {formatCurrency(entry.balance.allowed.value)}
                </p>
              </div>
              <div className="min-w-0 rounded-md bg-muted p-2 text-center">
                <p className="text-xs text-muted-foreground">Used</p>
                <p className="text-sm font-semibold wrap-anywhere">
                  {formatCurrency(entry.balance.used.value)}
                </p>
              </div>
              <div className="min-w-0 rounded-md bg-muted p-2 text-center">
                <p className="text-xs text-muted-foreground">Remaining</p>
                <p
                  className={cn(
                    "text-sm font-semibold wrap-anywhere",
                    remaining !== null && remaining < entry.balance.allowed.value * 0.2
                      ? "text-destructive"
                      : "text-primary"
                  )}
                >
                  {remaining !== null ? formatCurrency(remaining) : "—"}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ProcedureHeader({ procedure }: { procedure: EligibilityProcedure }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            Procedure
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            {procedure.display ?? procedure.code}
            <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">
              ({procedure.code})
            </span>
          </p>
          {procedure.category && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Category: {procedure.category.display}
            </p>
          )}
        </div>
        {procedure.authorization_required && (
          <Badge variant="amber">Pre-Authorization Required</Badge>
        )}
      </div>

      {procedure.allowed_amount && (
        <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm">
          <WalletIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="text-muted-foreground">
            Package Rate:{" "}
            <span className="font-semibold text-foreground">
              {formatCurrency(procedure.allowed_amount.value)}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}

function RequiredDocuments({
  documents,
}: {
  documents: EligibilityProcedure["required_documents"];
}) {
  if (!documents.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        <FileTextIcon className="size-4" aria-hidden="true" />
        <span>Required Documents</span>
        <Badge variant="secondary" size="sm">
          {documents.length}
        </Badge>
      </div>
      <ul className="divide-y divide-border rounded-md border">
        {documents.map((doc, i) => (
          <li key={i} className="flex items-start gap-3 px-3 py-2">
            <FileIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">{doc.display}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {doc.code}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The payer returns the plan-level questionnaires on every procedure as well.
 * Only the ones the plan attaches to the procedure's own benefit are mandatory,
 * which is also how the claim form tells the two apart.
 */
function useItemLevelQuestionnaires(
  procedure: EligibilityProcedure,
  focalPolicy: Policy | undefined,
) {
  const hasQuestionnaires = procedure.required_questionnaires.length > 0;
  const { planId } = useFocalPlanId(hasQuestionnaires ? focalPolicy : undefined);

  const { data: benefit } = useQuery({
    queryKey: ["insurancePlanBenefit", "lookup", planId, procedure.code],
    queryFn: () =>
      apis.insurancePlanBenefit.lookup({
        insurance_plan: planId!,
        type_code: procedure.code,
      }),
    enabled: Boolean(hasQuestionnaires && planId && procedure.code),
    staleTime: 5 * 60 * 1000,
  });

  return useMemo(() => {
    if (!benefit) return [];
    const itemLevelIds = new Set<string>();
    for (const req of benefit.supporting_info_requirements) {
      const fhirId = req.questionnaire?.fhir_id;
      if (req.documentation_url && fhirId) itemLevelIds.add(fhirId);
    }
    return procedure.required_questionnaires.filter((q) =>
      itemLevelIds.has(q.id),
    );
  }, [benefit, procedure.required_questionnaires]);
}

function RequiredQuestionnaires({
  procedure,
  focalPolicy,
}: {
  procedure: EligibilityProcedure;
  focalPolicy: Policy | undefined;
}) {
  const questionnaires = useItemLevelQuestionnaires(procedure, focalPolicy);

  if (!questionnaires.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        <ClipboardListIcon className="size-4" aria-hidden="true" />
        <span>Required Questionnaires</span>
        <Badge variant="secondary" size="sm">
          {questionnaires.length}
        </Badge>
      </div>
      <ul className="divide-y divide-border rounded-md border">
        {questionnaires.map((q) => (
          <li key={q.id} className="flex items-start gap-3 px-3 py-2">
            <ClipboardIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">{q.display}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {q.id}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DiscoveryView({
  insurances,
  disposition,
}: {
  insurances: InsuranceEntry[];
  disposition: string | null;
}) {
  const primaryInforce = insurances.find((e) => e.is_primary)?.inforce;
  return (
    <div className="flex flex-col gap-4">
      <DispositionBanner disposition={disposition} inforce={primaryInforce} />
      <div className="flex flex-col gap-3">
        {insurances.map((entry, i) => (
          <MemberCard key={i} entry={entry} />
        ))}
      </div>
    </div>
  );
}

function ValidationView({
  insurances,
  disposition,
}: {
  insurances: InsuranceEntry[];
  disposition: string | null;
}) {
  const wallet = getFamilyWallet(insurances);
  const familyAllowed = wallet?.allowed ?? 0;
  const familyUsed = wallet?.used ?? 0;
  const familyRemaining = wallet?.remaining ?? 0;
  const isLow = familyRemaining < familyAllowed * 0.2;

  return (
    <div className="flex flex-col gap-4">
      {wallet && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex items-center gap-2">
            <WalletIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold">
              Family Wallet Summary
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="min-w-0 rounded-md bg-muted p-2 text-center">
              <p className="text-xs text-muted-foreground">Total Allowed</p>
              <p className="text-sm font-semibold wrap-anywhere">
                {formatCurrency(familyAllowed)}
              </p>
            </div>
            <div className="min-w-0 rounded-md bg-muted p-2 text-center">
              <p className="text-xs text-muted-foreground">Total Used</p>
              <p className="text-sm font-semibold wrap-anywhere">
                {formatCurrency(familyUsed)}
              </p>
            </div>
            <div className="min-w-0 rounded-md bg-muted p-2 text-center">
              <p className="text-xs text-muted-foreground">Remaining</p>
              <p
                className={cn(
                  "text-sm font-semibold wrap-anywhere",
                  isLow ? "text-destructive" : "text-primary"
                )}
              >
                {formatCurrency(familyRemaining)}
              </p>
              {isLow && (
                <p className="text-xs text-destructive">Low balance</p>
              )}
            </div>
          </div>
        </div>
      )}

      <DispositionBanner
        disposition={disposition}
        inforce={insurances.find((e) => e.is_primary)?.inforce}
      />

      <div className="flex flex-col gap-3">
        {insurances.map((entry, i) => (
          <MemberCard key={i} entry={entry} showBalance />
        ))}
      </div>
    </div>
  );
}

function BenefitsView({
  insurances,
  disposition,
  showQuestionnaires = false,
  patientOnly = false,
  focalPolicy,
}: {
  insurances: InsuranceEntry[];
  disposition: string | null;
  showQuestionnaires?: boolean;
  patientOnly?: boolean;
  focalPolicy?: Policy;
}) {
  const primaryInsurances = insurances.filter((e) => e.is_primary);
  const displayedInsurances =
    patientOnly && primaryInsurances.length > 0
      ? primaryInsurances
      : insurances;

  const allItems = displayedInsurances.flatMap((ins) => ins.items ?? []);
  const excludedItems = allItems.filter((item) => item.excluded);
  const activeItems = allItems.filter((item) => !item.excluded);

  return (
    <div className="flex flex-col gap-4">
      {excludedItems.map((item, i) => (
        <Alert key={i} variant="destructive">
          <BanIcon aria-hidden="true" />
          <AlertTitle>
            {item.display ?? item.code} is not covered under the policy. Claim
            submission is blocked.
          </AlertTitle>
        </Alert>
      ))}

      <DispositionBanner
        disposition={disposition}
        inforce={insurances.find((e) => e.is_primary)?.inforce}
      />

      <div className="flex flex-col gap-3">
        {displayedInsurances.map((entry, i) => (
          <MemberCard key={i} entry={entry} />
        ))}
      </div>

      {activeItems.map((item, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Separator />
          <ProcedureHeader procedure={item} />
          <RequiredDocuments documents={item.required_documents} />
          {showQuestionnaires && (
            <RequiredQuestionnaires
              procedure={item}
              focalPolicy={focalPolicy}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function NotSubmittedState() {
  return (
    <EmptyState
      icon={<ClockIcon className="size-6 text-primary" aria-hidden="true" />}
      title="Not yet submitted"
      description="This request has been created but has not yet been sent to the gateway."
    />
  );
}

function DispatchErrorState({ error }: { error: string }) {
  return (
    <Alert variant="destructive">
      <XCircleIcon aria-hidden="true" />
      <AlertTitle>Gateway submission failed</AlertTitle>
      {error && <AlertDescription>{error}</AlertDescription>}
    </Alert>
  );
}

function PendingState() {
  return (
    <EmptyState
      icon={<ClockIcon className="size-6 text-primary" aria-hidden="true" />}
      title="Awaiting response from payer"
      description="The eligibility check is in progress. This may take a few moments."
    />
  );
}

function ErrorState({ error }: { error: object | null }) {
  return (
    <Alert variant="destructive">
      <XCircleIcon aria-hidden="true" />
      <AlertTitle>Payer returned an error response</AlertTitle>
      {error && (
        <AlertDescription className="min-w-0">
          <pre className="max-h-24 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">
            {JSON.stringify(error, null, 2)}
          </pre>
        </AlertDescription>
      )}
    </Alert>
  );
}

function EmptyInsurancesState() {
  return (
    <EmptyState
      icon={<InfoIcon className="size-6 text-primary" aria-hidden="true" />}
      title="No coverage data returned"
      description="The payer did not return any insurance entries for this request."
    />
  );
}

function PurposeResponseContent({
  purpose,
  insurances,
  disposition,
  focalPolicy,
}: {
  purpose: CoverageEligibilityRequestPurposeChoice;
  insurances: InsuranceEntry[];
  disposition: string | null;
  focalPolicy?: Policy;
}) {
  switch (purpose) {
    case "discovery":
      return <DiscoveryView insurances={insurances} disposition={disposition} />;
    case "validation":
      return (
        <ValidationView insurances={insurances} disposition={disposition} />
      );
    case "benefits":
      return (
        <BenefitsView insurances={insurances} disposition={disposition} />
      );
    case "auth-requirements":
      return (
        <BenefitsView
          insurances={insurances}
          disposition={disposition}
          showQuestionnaires
          patientOnly
          focalPolicy={focalPolicy}
        />
      );
  }
}

interface CoverageEligibilityCardProps {
  coverageEligibilityRequest: CoverageEligibilityRequest;
  /** Actions rendered in the card footer row. */
  footerActions?: ReactNode;
  /** Extra content rendered directly under the card header (alerts, banners, etc.). */
  headerBanner?: ReactNode;
}

const CoverageEligibilityCard: FC<CoverageEligibilityCardProps> = ({
  coverageEligibilityRequest,
  footerActions,
  headerBanner,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const status = useMemo(
    () => deriveStatus(coverageEligibilityRequest),
    [coverageEligibilityRequest]
  );

  const response = coverageEligibilityRequest.latest_response;
  const purposes = coverageEligibilityRequest.purpose;
  const isMultiPurpose = purposes.length > 1;
  const focalPolicy = pickFocalPolicy(coverageEligibilityRequest.insurance);

  const renderResponseContent = () => {
    // Dispatch-level states take priority
    if (status === "not-submitted") return <NotSubmittedState />;
    if (status === "dispatch-error")
      return (
        <DispatchErrorState error={coverageEligibilityRequest.dispatch_error} />
      );

    const partialBanner =
      status === "partial" ? (
        <Alert variant="warning">
          <ClockIcon aria-hidden="true" />
          <AlertTitle>
            Partially processed — awaiting the final payer response. No action
            needed.
          </AlertTitle>
        </Alert>
      ) : null;

    if (!response) return partialBanner ?? <PendingState />;
    if (response.outcome === "error")
      return (
        <div className="flex flex-col gap-3">
          {partialBanner}
          <ErrorState error={response.error} />
        </div>
      );
    if (!response.insurances || response.insurances.length === 0)
      return (
        <div className="flex flex-col gap-3">
          {partialBanner}
          <EmptyInsurancesState />
        </div>
      );

    const purposeContent = isMultiPurpose ? (
      <Tabs defaultValue={purposes[0]} className="gap-4">
        {/* p-px keeps the list's outer ring visible inside the scroll container */}
        <div className="overflow-x-auto p-px">
          <TabsList className="w-full min-w-max">
            {purposes.map((p) => (
              <TabsTrigger key={p} value={p}>
                {PURPOSE_LABEL[p]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {purposes.map((p) => (
          <TabsContent key={p} value={p}>
            <PurposeResponseContent
              purpose={p}
              insurances={response.insurances!}
              disposition={response.disposition}
              focalPolicy={focalPolicy}
            />
          </TabsContent>
        ))}
      </Tabs>
    ) : (
      <PurposeResponseContent
        purpose={purposes[0]}
        insurances={response.insurances}
        disposition={response.disposition}
        focalPolicy={focalPolicy}
      />
    );

    if (partialBanner) {
      return (
        <div className="flex flex-col gap-4">
          {partialBanner}
          {purposeContent}
        </div>
      );
    }

    return purposeContent;
  };

  return (
    <Card>
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-col gap-1">
              <CardTitle className="capitalize">
                {formatPurposeTitle(purposes)} Request
              </CardTitle>
              <CardDescription>
                {isMultiPurpose
                  ? purposes.map((p) => PURPOSE_DESCRIPTION[p]).join(" · ")
                  : PURPOSE_DESCRIPTION[purposes[0]]}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={STATUS_BADGE_VARIANT[status]}>
                <StatusIcon status={status} />
                {STATUS_LABEL[status]}
              </Badge>
              <Badge
                variant={
                  PRIORITY_BADGE_VARIANT[coverageEligibilityRequest.priority]
                }
                className="capitalize"
              >
                {coverageEligibilityRequest.priority}
              </Badge>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono wrap-anywhere">
              #{coverageEligibilityRequest.id}
            </span>
            <span>
              {coverageEligibilityRequest.item?.length ?? 0} item(s)
            </span>
            {response?.disposition && status === "completed" && (
              <span className="max-w-[200px] truncate">
                {response.disposition}
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {headerBanner}

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <div className="flex items-center gap-1">
                <CalendarIcon className="size-3.5" aria-hidden="true" />
                <span>
                  Created {formatDate(coverageEligibilityRequest.created_date)}
                </span>
              </div>
              {coverageEligibilityRequest.dispatched_at && (
                <div className="flex items-center gap-1">
                  <SendIcon className="size-3.5" aria-hidden="true" />
                  <span>
                    Submitted{" "}
                    {formatDate(coverageEligibilityRequest.dispatched_at)}
                  </span>
                </div>
              )}
              {response && status === "completed" && (
                <div className="flex items-center gap-1">
                  <StatusIcon status={status} className="size-3.5" />
                  <span>{formatDate(response.created_date)}</span>
                </div>
              )}
            </div>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="icon-sm">
                <ChevronDownIcon
                  className={cn("transition-transform", isOpen && "rotate-180")}
                  aria-hidden="true"
                />
                <span className="sr-only">Toggle details</span>
              </Button>
            </CollapsibleTrigger>
          </div>

          <CollapsibleContent className="border-t pt-4">
            {renderResponseContent()}
          </CollapsibleContent>

          {footerActions && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 empty:hidden">
              {footerActions}
            </div>
          )}
        </CardContent>
      </Collapsible>
    </Card>
  );
};

export default CoverageEligibilityCard;
