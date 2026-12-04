import {
  AlarmClockMinusIcon,
  AlertCircleIcon,
  BanknoteIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClipboardCopyIcon,
  SendIcon,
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
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FC, Fragment, ReactNode, useMemo, useState } from "react";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Claim, ClaimPriorityChoice, ClaimResponse } from "@/types/claim";
import ClaimNotificationSheet from "./claim-notification-sheet";
import {
  deriveClaimOutcome,
  isDischargeRequest,
} from "@/components/nhcx-encounter-tab/flow";
import {
  itemStatusBadgeVariant,
  parseItemAdjudication,
  parseQueryNotes,
} from "@/lib/claim-response";
import { Separator } from "@/components/ui/separator";

interface ClaimCardProps {
  claim: Claim;
  footerActions?: ReactNode;
  headerBanner?: ReactNode;
  copay?: number | null;
  approvalShortfallPercent?: number | null;
}

type ResponseStatus = {
  label: string;
  variant: BadgeVariant;
};

const PRIORITY_BADGE_VARIANT: Record<ClaimPriorityChoice, BadgeVariant> = {
  stat: "destructive",
  normal: "blue",
  deferred: "secondary",
};

function getResponseStatus(claim: Claim): ResponseStatus {
  const response = claim.latest_response;

  if (claim.status === "cancelled") {
    return { label: "Cancelled", variant: "secondary" };
  }

  // Dispatch-level status takes priority when it gives us specific information
  if (claim.dispatch_status === "error") {
    return { label: "Submission Failed", variant: "destructive" };
  }
  if (claim.dispatch_status === "pending") {
    return { label: "Not Submitted", variant: "secondary" };
  }
  if (claim.dispatch_status === "awaiting") {
    return { label: "Awaiting Response", variant: "amber" };
  }

  if (!response) {
    return { label: "Pending", variant: "amber" };
  }

  if (isDischargeRequest(claim)) {
    const outcome = deriveClaimOutcome(claim);
    if (outcome === "approved") return { label: "Approved", variant: "green" };
    if (outcome === "queried") return { label: "Queried", variant: "amber" };
    if (outcome === "rejected")
      return { label: "Rejected", variant: "destructive" };
    return { label: "Pending", variant: "amber" };
  }

  // Adjudication-based status (preferred)
  const statusEntry = response.adjudication?.find(
    (a) => a.category?.coding?.[0]?.code === "status"
  );
  const code = statusEntry?.reason?.coding?.[0]?.code?.toLowerCase();

  if (code === "approved") return { label: "Approved", variant: "green" };
  if (code === "queried") return { label: "Queried", variant: "amber" };
  if (code === "rejected")
    return { label: "Rejected", variant: "destructive" };

  // Outcome fallback
  if (response.outcome === "queued")
    return { label: "Queried", variant: "amber" };
  if (response.outcome === "error")
    return { label: "Error", variant: "destructive" };
  if (response.outcome === "complete")
    return { label: "Processed", variant: "blue" };

  // Amount-based fallback
  const totalRequested =
    claim.item?.reduce(
      (sum, item) => sum + item.unit_price * item.quantity.value,
      0
    ) ?? 0;
  const totalApproved =
    response.item?.reduce(
      (sum, item) => sum + (item.adjudication?.[0]?.amount?.value ?? 0),
      0
    ) ?? 0;

  if (totalApproved === 0) return { label: "Rejected", variant: "destructive" };
  if (totalApproved >= totalRequested)
    return { label: "Approved", variant: "green" };
  return { label: "Partially Approved", variant: "amber" };
}

function StatusIcon({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  if (
    label === "Approved" ||
    label === "Processed" ||
    label === "Partially Approved"
  )
    return <CheckCircleIcon className={className} aria-hidden="true" />;
  if (
    label === "Rejected" ||
    label === "Error" ||
    label === "Cancelled" ||
    label === "Submission Failed"
  )
    return <XCircleIcon className={className} aria-hidden="true" />;
  return <AlarmClockMinusIcon className={className} aria-hidden="true" />;
}

function getResponseTypeLabel(use: string | null | undefined): string {
  switch (use) {
    case "preauthorization":
      return "Pre-Authorization";
    case "claim":
      return "Claim";
    case "predetermination":
      return "Pre-Determination";
    default:
      return "";
  }
}

function getTotals(response: ClaimResponse | undefined) {
  const find = (code: string) =>
    response?.total?.find(
      (t) => t.category?.coding?.[0]?.code === code
    )?.amount?.value ?? null;
  return {
    submitted: find("submitted"),
    eligible: find("eligible"),
    benefit: find("benefit"),
    tax: find("tax"),
    incentive: find("incentive"),
  };
}

const ClaimCard: FC<ClaimCardProps> = ({
  claim,
  footerActions,
  headerBanner,
  copay,
  approvalShortfallPercent,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const responseStatus = useMemo(() => getResponseStatus(claim), [claim]);
  const response = claim.latest_response;
  const totals = useMemo(() => getTotals(response), [response]);

  const hasCopay = typeof copay === "number";
  const copayApplies = hasCopay && copay! > 0;
  const hasShortfall =
    typeof approvalShortfallPercent === "number" &&
    approvalShortfallPercent > 0;

  const payerClaimNumber = useMemo(() => {
    return (
      response?.identifier?.find((id) => id.type?.coding?.[0]?.code === "CLN")
        ?.value ?? null
    );
  }, [response]);

  const isDischarge = isDischargeRequest(claim);
  const responseTypeLabel = !response
    ? ""
    : isDischarge
      ? "Discharge"
      : getResponseTypeLabel(response.use);

  const claimTypeDisplay = response?.type?.coding?.[0]?.display ?? null;

  const showPreAuthRef =
    response?.use === "preauthorization" && !!response?.pre_auth_ref;

  const headerAmount = useMemo(() => {
    if (totals.benefit !== null) return totals.benefit;
    if (response?.total?.length) {
      return response.total.reduce((sum, t) => sum + (t.amount?.value ?? 0), 0);
    }
    return (
      claim.item?.reduce(
        (sum, item) => sum + item.unit_price * item.quantity.value,
        0,
      ) ?? 0
    );
  }, [totals.benefit, response, claim.item]);

  const copyPreAuthRef = () => {
    if (!response?.pre_auth_ref) return;
    navigator.clipboard.writeText(response.pre_auth_ref).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <Card>
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-col gap-1">
              <CardTitle className="capitalize">
                {isDischarge ? "discharge" : claim.use}
              </CardTitle>
              <CardDescription className="text-xs">
                <p className="wrap-anywhere">Claim ID: #{claim.id}</p>
                <p className="wrap-anywhere">Flow ID: #{claim.claim_flow_id}</p>
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={responseStatus.variant}>
                <StatusIcon label={responseStatus.label} />
                {responseStatus.label}
              </Badge>
              {responseTypeLabel && (
                <Badge variant="outline">{responseTypeLabel}</Badge>
              )}
              {claim.is_paid ? (
                <Badge variant="green">
                  <CheckCircleIcon aria-hidden="true" />
                  Paid
                </Badge>
              ) : (
                claim.payment_received && (
                  <Badge variant="blue">
                    <BanknoteIcon aria-hidden="true" />
                    Payment received
                  </Badge>
                )
              )}
              {copayApplies && (
                <Badge variant="amber">
                  <WalletIcon aria-hidden="true" />
                  Copay {formatCurrency(copay!)}
                </Badge>
              )}
              <Badge
                variant={PRIORITY_BADGE_VARIANT[claim.priority]}
                className="capitalize"
              >
                {claim.priority}
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {headerBanner}

          <div className="flex items-end justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="text-2xl leading-tight font-bold tabular-nums">
                {formatCurrency(headerAmount)}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <div className="flex items-center gap-1">
                  <CalendarIcon className="size-3.5" aria-hidden="true" />
                  <span>Created on: {formatDate(claim.created_date)}</span>
                </div>
                {claim.dispatched_at && (
                  <div className="flex items-center gap-1">
                    <SendIcon className="size-3.5" aria-hidden="true" />
                    <span>
                      Submitted on: {formatDate(claim.dispatched_at)}
                    </span>
                  </div>
                )}
                {response &&
                  responseStatus.label !== "Pending" &&
                  responseStatus.label !== "Not Submitted" &&
                  responseStatus.label !== "Awaiting Response" &&
                  responseStatus.label !== "Submission Failed" && (
                    <div className="flex items-center gap-1">
                      <StatusIcon
                        label={responseStatus.label}
                        className="size-3.5"
                      />
                      <span>
                        {responseStatus.label} on:{" "}
                        {formatDate(response.created_date)}
                      </span>
                    </div>
                  )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <ClaimNotificationSheet claim={claim} />
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="icon-sm">
                  <ChevronDownIcon
                    className={cn(
                      "transition-transform",
                      isOpen && "rotate-180",
                    )}
                    aria-hidden="true"
                  />
                  <span className="sr-only">Toggle details</span>
                </Button>
              </CollapsibleTrigger>
            </div>
          </div>

          <CollapsibleContent className="border-t pt-4">
            <div className="flex flex-col gap-5">
              {claim.dispatch_status === "error" && (
                <Alert variant="destructive">
                  <XCircleIcon aria-hidden="true" />
                  <AlertTitle>Gateway submission failed</AlertTitle>
                  {claim.dispatch_error && (
                    <AlertDescription>{claim.dispatch_error}</AlertDescription>
                  )}
                </Alert>
              )}

              {response && (
                <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                  {response.disposition && (
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Payer Note
                      </p>
                      <p className="mt-0.5 text-sm">{response.disposition}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-x-6 gap-y-3 empty:hidden sm:grid-cols-2">
                    {payerClaimNumber && (
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">
                          Payer Claim No.
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-medium break-all">
                          {payerClaimNumber}
                        </p>
                      </div>
                    )}

                    {claimTypeDisplay && (
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">
                          Claim Type
                        </p>
                        <p className="mt-0.5 text-sm font-medium">
                          {claimTypeDisplay}
                        </p>
                      </div>
                    )}
                  </div>

                  {showPreAuthRef && (
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Pre-Authorization Reference
                      </p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p className="font-mono text-sm font-medium break-all">
                          {response.pre_auth_ref}
                        </p>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="shrink-0"
                          onClick={copyPreAuthRef}
                        >
                          <ClipboardCopyIcon aria-hidden="true" />
                          {copied ? "Copied!" : "Copy"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {response?.total && response.total.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">Totals</p>
                  <div className="divide-y divide-border rounded-md border">
                    {[
                      { label: "Submitted", value: totals.submitted },
                      { label: "Eligible", value: totals.eligible },
                      {
                        label: "Benefit Payable",
                        value: totals.benefit,
                        highlight: true,
                      },
                      { label: "Tax", value: totals.tax },
                      { label: "Hospital Incentive", value: totals.incentive },
                    ]
                      .filter((row) => row.value !== null)
                      .map((row) => (
                        <div
                          key={row.label}
                          className={cn(
                            "flex items-center justify-between gap-3 px-3 py-2 text-sm",
                            row.highlight && "bg-muted/50",
                          )}
                        >
                          <span
                            className={cn(
                              "text-muted-foreground",
                              row.highlight && "font-semibold text-foreground",
                            )}
                          >
                            {row.label}
                          </span>
                          {responseStatus.label === "Queried" &&
                          row.value === 0 &&
                          row.highlight ? (
                            <Badge variant="amber">Pending adjudication</Badge>
                          ) : (
                            <span
                              className={cn(
                                "font-medium tabular-nums",
                                row.highlight && "font-semibold text-primary",
                              )}
                            >
                              {formatCurrency(row.value!)}
                            </span>
                          )}
                        </div>
                      ))}
                    {typeof approvalShortfallPercent === "number" && (
                      <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="text-muted-foreground">
                          Shortfall Difference (Submitted vs Approved)
                        </span>
                        <Badge
                          variant={hasShortfall ? "amber" : "green"}
                          className="tabular-nums"
                        >
                          {approvalShortfallPercent.toFixed(1)}%
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {hasCopay && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">Patient Copay</p>
                  <div className="rounded-md border">
                    <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="text-muted-foreground">
                        Copay (out-of-pocket)
                      </span>
                      <Badge
                        variant={copayApplies ? "amber" : "green"}
                        className="tabular-nums"
                      >
                        {formatCurrency(copay!)}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Items</p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Submitted</TableHead>
                      {response && (
                        <>
                          <TableHead className="text-right">Eligible</TableHead>
                          <TableHead className="text-right">
                            Elig.&nbsp;%
                          </TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                        </>
                      )}
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {claim.item?.map((item) => {
                      const respItem = response?.item?.find(
                        (r) => r.itemSequence === item.sequence,
                      );
                      const parsed = respItem
                        ? parseItemAdjudication(respItem)
                        : null;
                      const claimedAmount =
                        item.unit_price * item.quantity.value;
                      const queryNotes = parseQueryNotes(
                        parsed?.notes ?? null,
                      );

                      const totalCols = response ? 6 : 3;
                      const hasNotes = queryNotes.length > 0;

                      return (
                        <Fragment key={item.sequence}>
                          <TableRow className={cn(hasNotes && "border-0")}>
                            <TableCell className="min-w-40 whitespace-normal">
                              <div className="font-medium">
                                {item.product_or_service.code}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {item.product_or_service.display}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {parsed?.submitted !== null && parsed !== null
                                ? formatCurrency(parsed.submitted!)
                                : formatCurrency(claimedAmount)}
                            </TableCell>
                            {response && (
                              <>
                                <TableCell className="text-right tabular-nums">
                                  {parsed?.eligible !== null && parsed !== null
                                    ? formatCurrency(parsed.eligible!)
                                    : "—"}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {parsed?.eligPercent !== null &&
                                  parsed !== null
                                    ? `${parsed.eligPercent}%`
                                    : "—"}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {parsed?.eligQuantity !== null &&
                                  parsed !== null
                                    ? parsed.eligQuantity
                                    : "—"}
                                </TableCell>
                              </>
                            )}
                            <TableCell className="text-right">
                              {parsed ? (
                                <Badge
                                  variant={itemStatusBadgeVariant(
                                    parsed.itemStatus,
                                  )}
                                  className="capitalize"
                                >
                                  {parsed.itemStatus ?? "—"}
                                </Badge>
                              ) : (
                                <Badge variant="amber">Pending</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                          {hasNotes && (
                            <TableRow>
                              <TableCell
                                colSpan={totalCols}
                                className="pt-0 text-xs whitespace-normal text-muted-foreground"
                              >
                                <span className="font-medium">Note: </span>
                                {queryNotes.length > 1 ? (
                                  <ul className="mt-0.5 flex list-inside list-disc flex-col gap-0.5">
                                    {queryNotes.map((n, i) => (
                                      <li key={i}>{n}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <span>{queryNotes[0]}</span>
                                )}
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell
                        colSpan={response ? 5 : 2}
                        className="text-right text-xs font-normal text-muted-foreground"
                      >
                        Total Submitted
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(
                          claim.item?.reduce(
                            (sum, item) =>
                              sum + item.unit_price * item.quantity.value,
                            0,
                          ),
                        )}
                      </TableCell>
                    </TableRow>
                    {totals.benefit !== null && (
                      <TableRow>
                        <TableCell
                          colSpan={response ? 5 : 2}
                          className="text-right text-xs font-semibold"
                        >
                          Benefit Payable
                        </TableCell>
                        <TableCell className="text-right font-semibold text-primary tabular-nums">
                          {formatCurrency(totals.benefit)}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableFooter>
                </Table>
              </div>

              {response?.error && response.error.length > 0 && (
                <>
                  <Separator />
                  <Alert variant="destructive">
                    <AlertCircleIcon aria-hidden="true" />
                    <AlertTitle>Payer returned errors</AlertTitle>
                    <AlertDescription>
                      <ul className="flex flex-col gap-1 text-xs">
                        {response.error.map((e, i) => {
                          const code = e.code?.coding?.[0]?.code;
                          const display = e.code?.coding?.[0]?.display;
                          const field = e.expression?.[0] ?? null;
                          return (
                            <li key={i}>
                              <span className="font-mono font-medium">
                                {code}
                              </span>
                              {display && (
                                <span className="ml-1.5">{display}</span>
                              )}
                              {field && (
                                <span className="ml-1.5 font-mono opacity-80">
                                  ({field})
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </AlertDescription>
                  </Alert>
                </>
              )}
            </div>
          </CollapsibleContent>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 empty:hidden">
            {footerActions}
          </div>
        </CardContent>
      </Collapsible>
    </Card>
  );
};

export default ClaimCard;
