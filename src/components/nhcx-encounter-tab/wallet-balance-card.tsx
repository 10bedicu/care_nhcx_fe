import { RefreshCwIcon, WalletIcon } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { Button } from "@/components/ui/button";
import { CoverageEligibilityRequest } from "@/types/coverage_eligibility";
import { FC } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn, formatCurrency, toast } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { apis } from "@/apis";
import { getFamilyWallet } from "./flow";
import { useMutation, useQueryClient } from "@tanstack/react-query";

interface WalletBalanceCardProps {
  request?: CoverageEligibilityRequest;
  encounterId: string;
}

export const WalletBalanceCard: FC<WalletBalanceCardProps> = ({
  request,
  encounterId,
}) => {
  const queryClient = useQueryClient();

  const { mutate: refreshWalletBalance, isPending: isSubmitting } = useMutation(
    {
      // Clone the latest validation request's policy into a fresh automatic
      // wallet check and submit it. The backend marks it is_automatic so it
      // refreshes the balance here without adding a new timeline entry.
      mutationFn: () =>
        apis.coverageEligibilityRequest.walletCheck(request!.id),
      onSuccess: () => {
        toast.success("Coverage balance check submitted to payer");
        queryClient.invalidateQueries({
          queryKey: ["coverage-eligibility-requests", encounterId],
        });
      },
      onError: (error: Error) => {
        toast.error(error.message || "Failed to submit coverage balance check");
      },
    },
  );

  if (!request) return null;

  const response = request.latest_response;
  const insurances = response?.insurances ?? [];

  const isAwaiting =
    !response ||
    response.outcome === "queued" ||
    response.outcome === "partial";
  const isError = response?.outcome === "error";
  const wallet = getFamilyWallet(insurances);
  const hasBalance = !!wallet;

  const canRefresh = (request.insurance?.length ?? 0) > 0;
  const isRefreshing = isSubmitting || isAwaiting;

  const familyAllowed = wallet?.allowed ?? 0;
  const familyUsed = wallet?.used ?? 0;
  const remaining = wallet?.remaining ?? 0;
  const isLow = hasBalance && remaining < familyAllowed * 0.2;

  const lastChecked =
    response?.created_date ?? request.dispatched_at ?? request.created_date;
  const lastCheckedRelative = lastChecked
    ? formatDistanceToNow(new Date(lastChecked), { addSuffix: true })
    : null;

  const statusText = isSubmitting
    ? "Submitting…"
    : isAwaiting
      ? "Refreshing…"
      : lastCheckedRelative
        ? `Last checked ${lastCheckedRelative}`
        : null;

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WalletIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          Wallet Balance
        </CardTitle>
        {statusText && (
          <CardDescription className="text-xs">{statusText}</CardDescription>
        )}
        <CardAction>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => refreshWalletBalance()}
                  disabled={!canRefresh || isRefreshing}
                  aria-label="Run a new coverage balance check"
                >
                  {isRefreshing ? (
                    <Spinner aria-hidden="true" />
                  ) : (
                    <RefreshCwIcon aria-hidden="true" />
                  )}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Run a new coverage balance check</TooltipContent>
          </Tooltip>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {isError && (
          <p className="text-sm text-destructive">
            The payer could not return the wallet balance. Run a coverage
            balance check to try again.
          </p>
        )}

        {!isError && !hasBalance && isAwaiting && (
          <p className="text-sm text-muted-foreground">
            Waiting for the payer to confirm the latest wallet balance.
          </p>
        )}

        {!isError && !hasBalance && !isAwaiting && (
          <p className="text-sm text-muted-foreground">
            No wallet balance was returned for this policy.
          </p>
        )}

        {hasBalance && (
          <div className="grid gap-2 sm:grid-cols-3">
            {/* Rows on small screens: three columns cannot fit the amounts. */}
            <div className="flex min-w-0 items-center justify-between gap-3 rounded-md bg-muted px-3 py-2 sm:block sm:p-2 sm:text-center">
              <p className="text-xs text-muted-foreground">Total Allowed</p>
              <p className="text-sm font-semibold tabular-nums">
                {formatCurrency(familyAllowed)}
              </p>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 rounded-md bg-muted px-3 py-2 sm:block sm:p-2 sm:text-center">
              <p className="text-xs text-muted-foreground">Total Used</p>
              <p className="text-sm font-semibold tabular-nums">
                {formatCurrency(familyUsed)}
              </p>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 rounded-md bg-muted px-3 py-2 sm:block sm:p-2 sm:text-center">
              <p className="text-xs text-muted-foreground">Remaining</p>
              <div className="text-right sm:text-center">
                <p
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    isLow ? "text-destructive" : "text-primary",
                  )}
                >
                  {formatCurrency(remaining)}
                </p>
                {isLow && (
                  <p className="text-xs text-destructive">Low balance</p>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default WalletBalanceCard;
