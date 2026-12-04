import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import {
  BookOpenIcon,
  BuildingIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldIcon,
  StarIcon,
  TagIcon,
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FC, ReactNode, useState } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  InsurancePlan,
  InsurancePlanBenefit,
  InsurancePlanBenefitCondition,
  InsurancePlanBenefitDetail,
  InsurancePlanBenefitExclusion,
  InsurancePlanSupportingInfoRequirement,
  InsurancePlanTier,
} from "@/types/insurance_plan";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMutation, useQuery } from "@tanstack/react-query";

import { APIError } from "@/apis/request";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Policy } from "@/types/policy";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { apis } from "@/apis";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useGlobalStore } from "@/hooks/use-global-store";

const PAGE_SIZE = 10;

const formatCurrency = (amount: string, unit = "INR") =>
  `${unit} ${parseFloat(amount).toLocaleString("en-IN")}`;

const STATUS_BADGE_VARIANTS: Record<string, BadgeVariant> = {
  active: "green",
  draft: "secondary",
  retired: "secondary",
  unknown: "secondary",
};

const StatusBadge: FC<{ status: string }> = ({ status }) => (
  <Badge
    variant={STATUS_BADGE_VARIANTS[status] ?? STATUS_BADGE_VARIANTS.unknown}
    size="sm"
    className="capitalize"
  >
    {status === "active" && <CircleCheckIcon aria-hidden="true" />}
    {status}
  </Badge>
);

interface PlanHeaderProps {
  plan: InsurancePlan;
  policy: Policy;
  onRefresh: () => void;
  isRefreshing: boolean;
}

const PlanHeader: FC<PlanHeaderProps> = ({
  plan,
  policy,
  onRefresh,
  isRefreshing,
}) => (
  <div className="flex flex-col gap-3">
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="truncate text-sm font-semibold">{plan.name}</h3>
        <p className="truncate text-xs text-muted-foreground">
          {policy.productname}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <StatusBadge status={plan.status} />
          <Badge variant="outline" size="sm" className="font-mono">
            {plan.identifier_value}
          </Badge>
        </div>
      </div>
      <Button
        variant="outline"
        size="icon-sm"
        onClick={onRefresh}
        loading={isRefreshing}
        className="shrink-0"
        aria-label="Request Details"
      >
        {!isRefreshing && <RefreshCwIcon aria-hidden="true" />}
      </Button>
    </div>

    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {plan.period_start && (
        <div className="flex items-center gap-1.5">
          <CalendarIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {new Date(plan.period_start).toLocaleDateString()} –{" "}
            {plan.period_end
              ? new Date(plan.period_end).toLocaleDateString()
              : "ongoing"}
          </span>
        </div>
      )}
      {plan.owned_by_name && (
        <div className="flex min-w-0 items-center gap-1.5">
          <BuildingIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{plan.owned_by_name}</span>
        </div>
      )}
    </div>

    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
      {[
        { label: "Plans", value: plan.n_plans },
        { label: "Coverages", value: plan.n_coverages },
        { label: "Benefits", value: plan.n_benefits },
        { label: "Forms", value: plan.n_questionnaires },
      ].map(({ label, value }) => (
        <div key={label} className="rounded-md bg-muted p-2 text-center">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-sm font-semibold tabular-nums">
            {value.toLocaleString()}
          </div>
        </div>
      ))}
    </div>
  </div>
);

interface PlanTierPickerProps {
  planId: string;
  selectedTierId: string | null;
  onSelect: (tierId: string | null) => void;
}

const PlanTierPicker: FC<PlanTierPickerProps> = ({
  planId,
  selectedTierId,
  onSelect,
}) => {
  const { data: tiers, isLoading } = useQuery({
    queryKey: ["insurancePlan", planId, "plans"],
    queryFn: () => apis.insurancePlan.plans(planId),
    staleTime: 10 * 60 * 1000,
  });

  if (isLoading)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Spinner className="size-3.5" />
        Loading plan tiers…
      </div>
    );

  if (!tiers || tiers.length <= 1) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-muted-foreground">Plan Tier</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="xs"
          variant={selectedTierId === null ? "primary" : "outline"}
          aria-pressed={selectedTierId === null}
          onClick={() => onSelect(null)}
        >
          All (
          {tiers.reduce(
            (s: number, t: InsurancePlanTier) => s + t.n_benefits,
            0
          )}
          )
        </Button>
        {tiers.map((tier: InsurancePlanTier) => (
          <Button
            key={tier.id}
            type="button"
            size="xs"
            variant={selectedTierId === tier.id ? "primary" : "outline"}
            aria-pressed={selectedTierId === tier.id}
            onClick={() => onSelect(tier.id)}
          >
            {tier.type_display} ({tier.n_benefits.toLocaleString()})
          </Button>
        ))}
      </div>
    </div>
  );
};

interface BenefitListItemProps {
  benefit: InsurancePlanBenefit;
  onClick: () => void;
}

const BenefitListItem: FC<BenefitListItemProps> = ({ benefit, onClick }) => (
  <Button
    type="button"
    variant="ghost"
    onClick={onClick}
    className="h-auto w-full flex-col items-stretch gap-1.5 px-3 py-2 text-left font-normal tracking-normal whitespace-normal"
  >
    <span className="flex items-start justify-between gap-2">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 text-sm font-medium wrap-anywhere">
            {benefit.type_display}
          </span>
          {benefit.is_day_care && (
            <Badge variant="secondary" size="sm">
              Day care
            </Badge>
          )}
          {benefit.authorization_required && (
            <Badge variant="amber" size="sm">
              Auth required
            </Badge>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-mono">{benefit.type_code}</span>
          <span aria-hidden="true">·</span>
          <span>{benefit.coverage_type_display}</span>
          {benefit.procedure_type && (
            <>
              <span aria-hidden="true">·</span>
              <span>{benefit.procedure_type}</span>
            </>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="text-sm font-semibold tabular-nums">
          {formatCurrency(benefit.max_cost)}
        </span>
        {benefit.min_cost !== benefit.max_cost && (
          <span className="text-xs text-muted-foreground tabular-nums">
            from {formatCurrency(benefit.min_cost)}
          </span>
        )}
      </span>
    </span>
    {(benefit.has_questionnaire ||
      benefit.requires_supporting_info ||
      benefit.has_stratification_qualifier) && (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {benefit.requires_supporting_info && (
          <span className="inline-flex items-center gap-1">
            <FileTextIcon className="size-3.5" aria-hidden="true" />
            {benefit.supporting_info_count} docs
          </span>
        )}
        {benefit.has_questionnaire && (
          <span className="inline-flex items-center gap-1">
            <BookOpenIcon className="size-3.5" aria-hidden="true" />
            Forms
          </span>
        )}
        {benefit.has_stratification_qualifier && (
          <span className="inline-flex items-center gap-1">
            <TagIcon className="size-3.5" aria-hidden="true" />
            Tiered pricing
          </span>
        )}
      </span>
    )}
  </Button>
);

interface BenefitDetailDialogProps {
  benefitId: string | null;
  open: boolean;
  onClose: () => void;
}

const SISRRow: FC<{ sisr: InsurancePlanSupportingInfoRequirement }> = ({
  sisr,
}) => {
  const label =
    sisr.code?.coding?.[0]?.display ||
    sisr.code_code ||
    sisr.category?.coding?.[0]?.display ||
    sisr.category_code;

  if (sisr.questionnaire) {
    return (
      <li className="flex items-center justify-between gap-3 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <BookOpenIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="min-w-0 text-sm font-medium wrap-anywhere">
            {sisr.questionnaire.title}
          </span>
        </div>
        <Badge variant="purple" size="sm">
          Form
        </Badge>
      </li>
    );
  }

  if (sisr.documentation_url) {
    return (
      <li>
        <a
          href={sisr.documentation_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 px-3 py-2"
        >
          <span className="flex min-w-0 items-center gap-2">
            <ExternalLinkIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="min-w-0 text-sm font-medium underline underline-offset-4 wrap-anywhere">
              {label}
            </span>
          </span>
          <Badge variant="blue" size="sm">
            External
          </Badge>
        </a>
      </li>
    );
  }

  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <FileTextIcon
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="min-w-0 text-sm wrap-anywhere">
          Mandatory document: {label}
        </span>
      </div>
      <Badge variant="destructive" size="sm">
        Required
      </Badge>
    </li>
  );
};

const ConditionSummary: FC<{ condition: InsurancePlanBenefitCondition }> = ({
  condition,
}) => {
  const [parentsExpanded, setParentsExpanded] = useState(false);
  const parentProcedures = condition.parent_procedures ?? [];
  const PARENT_PREVIEW_COUNT = 8;
  const canToggleParents = parentProcedures.length > PARENT_PREVIEW_COUNT;
  const visibleParents =
    parentsExpanded || !canToggleParents
      ? parentProcedures
      : parentProcedures.slice(0, PARENT_PREVIEW_COUNT);

  const flags = [
    condition.approval_not_required && "No auth required",
    condition.is_day_care && "Day care",
    condition.implant_applicable && "Implant applicable",
    condition.stratification_allowed && "Stratification allowed",
    condition.enhancement_allowed && "Enhancement allowed",
    condition.standalone && "Standalone",
    condition.lama_dama_procedure && "LAMA/DAMA allowed",
    condition.unspecified && "Unspecified",
    condition.cyclic_procedure &&
      `Cyclic (max ${condition.maximum_cycles_allowed})`,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-muted/50 p-3">
      {condition.procedure_type && (
        <div className="text-sm">
          <span className="text-muted-foreground">Procedure type: </span>
          <span className="font-medium">{condition.procedure_type}</span>
        </div>
      )}
      {condition.quantity_allowed > 0 && (
        <div className="text-sm">
          <span className="text-muted-foreground">Quantity allowed: </span>
          <span className="font-medium">{condition.quantity_allowed}</span>
        </div>
      )}
      {condition.discharge_stages_lama_dama_procedure && (
        <div className="text-sm">
          <span className="text-muted-foreground">LAMA/DAMA stage: </span>
          <span className="font-medium">
            {condition.discharge_stages_lama_dama_procedure}
          </span>
        </div>
      )}
      {condition.parent_procedures?.length > 0 && (
        <div className="text-sm">
          <span className="text-muted-foreground">
            Parent procedures ({condition.parent_procedures.length}):{" "}
          </span>
          <span className="font-medium wrap-anywhere">
            {visibleParents.join(", ")}
            {canToggleParents && !parentsExpanded && "…"}
          </span>
          {canToggleParents && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ml-1 h-auto p-0 align-baseline"
              onClick={() => setParentsExpanded((prev) => !prev)}
            >
              {parentsExpanded
                ? "Show less"
                : `Show all ${condition.parent_procedures.length}`}
            </Button>
          )}
        </div>
      )}
      {flags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {flags.map((f) => (
            <Badge key={f?.toString()} variant="secondary" size="sm">
              {f}
            </Badge>
          ))}
        </div>
      )}
      {condition.description && (
        <p className="text-sm text-muted-foreground">{condition.description}</p>
      )}
    </div>
  );
};

const ExclusionRow: FC<{ exclusion: InsurancePlanBenefitExclusion }> = ({
  exclusion,
}) => (
  <div className="flex flex-col gap-1 rounded-md border bg-muted/50 p-3">
    <div className="text-sm font-medium text-destructive">
      {exclusion.category?.coding?.[0]?.display || exclusion.category_code}
    </div>
    {exclusion.statements.map((s, i) => (
      <p key={i} className="text-sm text-muted-foreground">
        {s}
      </p>
    ))}
  </div>
);

const DetailGroup: FC<{
  title: string;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}> = ({ title, count, defaultOpen, children }) => (
  <Collapsible defaultOpen={defaultOpen} className="flex flex-col">
    <CollapsibleTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        className="-mx-2 h-auto justify-between px-2 py-1.5"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          {title}
          <Badge variant="secondary" size="sm" counter>
            {count}
          </Badge>
        </span>
        <ChevronDownIcon
          className="text-muted-foreground transition-transform group-data-panel-open/button:rotate-180"
          aria-hidden="true"
        />
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent className="pt-2">{children}</CollapsibleContent>
  </Collapsible>
);

const BenefitDetailContent: FC<{ detail: InsurancePlanBenefitDetail }> = ({
  detail,
}) => {
  const baseCost = detail.costs.find((c) => c.type_code === "Procedure");
  const stratCosts = detail.costs.filter(
    (c) => c.type_code === "Stratification"
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {detail.type_code}
          </Badge>
          <Badge variant="secondary">{detail.coverage_type_display}</Badge>
          {detail.procedure_type && (
            <Badge variant="secondary">{detail.procedure_type}</Badge>
          )}
          {detail.is_day_care && <Badge variant="secondary">Day care</Badge>}
          {detail.authorization_required && (
            <Badge variant="amber">Auth required</Badge>
          )}
        </div>
        {detail.specialty_category_display && (
          <p className="text-xs text-muted-foreground">
            {detail.specialty_category_display}
          </p>
        )}
      </div>

      <Separator />

      <div className="flex flex-col gap-3">
        <h4 className="text-sm font-semibold">Pricing</h4>

        {baseCost && (
          <div className="flex items-center justify-between gap-3 rounded-md bg-muted p-3">
            <span className="text-sm text-muted-foreground">
              Base / package rate
            </span>
            <span className="text-sm font-semibold tabular-nums">
              {parseFloat(baseCost.value_amount) === 0
                ? "Fully covered"
                : formatCurrency(baseCost.value_amount, baseCost.value_unit)}
            </span>
          </div>
        )}

        {stratCosts.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Ward-tier pricing
            </p>
            <ul className="divide-y divide-border rounded-md border empty:hidden">
              {stratCosts.map((cost) =>
                cost.qualifiers.map((q) => (
                  <li
                    key={q.id}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        {q.qualifier?.coding?.[0]?.display || q.qualifier_code}
                      </div>
                      <div className="text-xs text-muted-foreground capitalize">
                        {q.qualifier_type}
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatCurrency(cost.value_amount, cost.value_unit)}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}

        {detail.limits.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Limits</p>
            <ul className="divide-y divide-border rounded-md border">
              {detail.limits.map((limit) => (
                <li
                  key={limit.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="text-sm text-muted-foreground">
                    {limit.code?.coding?.[0]?.display || "Maximum payout"}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatCurrency(limit.value_amount, limit.value_unit)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {detail.supporting_info_requirements.length > 0 && (
        <>
          <Separator />
          <DetailGroup
            title="Supporting Documents"
            count={detail.supporting_info_requirements.length}
            defaultOpen
          >
            <ul className="divide-y divide-border rounded-md border">
              {detail.supporting_info_requirements.map((sisr) => (
                <SISRRow key={sisr.id} sisr={sisr} />
              ))}
            </ul>
          </DetailGroup>
        </>
      )}

      {detail.conditions.length > 0 && (
        <>
          <Separator />
          <DetailGroup title="Conditions" count={detail.conditions.length}>
            <div className="flex flex-col gap-2">
              {detail.conditions.map((c) => (
                <ConditionSummary key={c.id} condition={c} />
              ))}
            </div>
          </DetailGroup>
        </>
      )}

      {detail.exclusions.length > 0 && (
        <>
          <Separator />
          <DetailGroup title="Exclusions" count={detail.exclusions.length}>
            <div className="flex flex-col gap-2">
              {detail.exclusions.map((e) => (
                <ExclusionRow key={e.id} exclusion={e} />
              ))}
            </div>
          </DetailGroup>
        </>
      )}

      {detail.questionnaires.length > 0 && (
        <>
          <Separator />
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">Required Forms</h4>
            <ul className="divide-y divide-border rounded-md border">
              {detail.questionnaires.map((q) => (
                <li
                  key={q.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium wrap-anywhere">
                      {q.title}
                    </div>
                    <div className="text-xs text-muted-foreground wrap-anywhere">
                      {q.fhir_id}
                    </div>
                  </div>
                  <StatusBadge status={q.status} />
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
};

const BenefitDetailDialog: FC<BenefitDetailDialogProps> = ({
  benefitId,
  open,
  onClose,
}) => {
  const { data: detail, isLoading } = useQuery({
    queryKey: ["insurancePlanBenefit", benefitId],
    queryFn: () => apis.insurancePlanBenefit.get(benefitId!),
    enabled: open && Boolean(benefitId),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {detail ? detail.type_display : "Loading…"}
          </DialogTitle>
        </DialogHeader>
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Spinner className="size-6 text-primary" />
          </div>
        )}
        {detail && <BenefitDetailContent detail={detail} />}
      </DialogContent>
    </Dialog>
  );
};

interface BenefitBrowserProps {
  planId: string;
  tierId: string | null;
}

const BenefitBrowser: FC<BenefitBrowserProps> = ({ planId, tierId }) => {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedBenefitId, setSelectedBenefitId] = useState<string | null>(
    null
  );

  const handleSearch = (value: string) => {
    setSearch(value);
    clearTimeout(
      (window as { _benefitSearchTimer?: ReturnType<typeof setTimeout> })
        ._benefitSearchTimer
    );
    (
      window as { _benefitSearchTimer?: ReturnType<typeof setTimeout> }
    )._benefitSearchTimer = setTimeout(() => {
      setDebouncedSearch(value);
      setOffset(0);
    }, 400);
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "insurancePlanBenefit",
      "list",
      planId,
      tierId,
      debouncedSearch,
      offset,
    ],
    queryFn: () =>
      apis.insurancePlanBenefit.list({
        insurance_plan: planId,
        ...(tierId ? { plan_tier: tierId } : {}),
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        limit: PAGE_SIZE,
        offset,
      }),
    staleTime: 2 * 60 * 1000,
  });

  const totalPages = data ? Math.ceil(data.count / PAGE_SIZE) : 0;
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div className="flex flex-col gap-3">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Search procedures…"
        />
        {isFetching && (
          <InputGroupAddon align="inline-end">
            <Spinner />
          </InputGroupAddon>
        )}
      </InputGroup>

      {data && (
        <p className="text-xs text-muted-foreground">
          {data.count.toLocaleString()} benefit
          {data.count !== 1 ? "s" : ""}
          {debouncedSearch && ` matching "${debouncedSearch}"`}
        </p>
      )}

      {isLoading && !data ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data?.results?.length === 0 ? (
        <EmptyState
          icon={<SearchIcon className="size-6 text-primary" />}
          title="No benefits found"
        />
      ) : (
        <ul className="divide-y divide-border rounded-md border empty:hidden">
          {data?.results?.map((benefit) => (
            <li key={benefit.id}>
              <BenefitListItem
                benefit={benefit}
                onClick={() => setSelectedBenefitId(benefit.id)}
              />
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            disabled={offset === 0}
            aria-label="Previous page"
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <span className="text-xs text-muted-foreground">
            Page {currentPage} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setOffset(offset + PAGE_SIZE)}
            disabled={!data?.next}
            aria-label="Next page"
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        </div>
      )}

      <BenefitDetailDialog
        benefitId={selectedBenefitId}
        open={Boolean(selectedBenefitId)}
        onClose={() => setSelectedBenefitId(null)}
      />
    </div>
  );
};

interface InsurancePlanTabContentProps {
  insurance: {
    sequence: number;
    focal: boolean;
    policy: Policy;
  };
}

const InsurancePlanTabContent: FC<InsurancePlanTabContentProps> = ({
  insurance,
}) => {
  const { policy } = insurance;
  const { getStore } = useGlobalStore();
  const [selectedTierId, setSelectedTierId] = useState<string | null>(null);

  const {
    data: listData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["insurancePlan", "list", policy.sno],
    queryFn: () =>
      apis.insurancePlan.list({
        identifier_value: "100155-IN2910001986", // FIXME: replace with policy.sno
      }),
    staleTime: 5 * 60 * 1000,
  });

  const plan: InsurancePlan | undefined = listData?.results?.[0];

  const refreshMutation = useMutation({
    mutationFn: () =>
      apis.insurancePlan.request({
        facility: getStore<string>("facilityId"),
        policy,
      }),
    onSuccess: () => {
      toast.success(
        "Insurance plan request submitted. Details will be available shortly."
      );
    },
    onError: () => {
      toast.error("Failed to request insurance plan details");
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
        <Skeleton className="h-10 w-full" />
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const is404 = error instanceof APIError && error.status === 404;

  if (error || !plan) {
    const unavailable = is404 || !plan;

    return (
      <Alert variant={unavailable ? "warning" : "destructive"}>
        {unavailable ? (
          <InfoIcon aria-hidden="true" />
        ) : (
          <CircleAlertIcon aria-hidden="true" />
        )}
        <AlertTitle>{policy.productname}</AlertTitle>
        <AlertDescription className="flex flex-col gap-1">
          <span>
            {unavailable
              ? "Plan details not yet available"
              : "Failed to load plan details"}
          </span>
          <span>
            {unavailable
              ? "No plan data found for this policy. Request details from the payer."
              : (error as Error)?.message || "An error occurred"}
          </span>
        </AlertDescription>
        <AlertAction>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refreshMutation.mutate()}
            loading={refreshMutation.isPending}
          >
            {!refreshMutation.isPending && <RefreshCwIcon aria-hidden="true" />}
            {refreshMutation.isPending ? "Requesting…" : "Request Details"}
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PlanHeader
        plan={plan}
        policy={policy}
        onRefresh={() => refreshMutation.mutate()}
        isRefreshing={refreshMutation.isPending}
      />

      {plan.n_plans > 1 && (
        <PlanTierPicker
          planId={plan.id}
          selectedTierId={selectedTierId}
          onSelect={setSelectedTierId}
        />
      )}

      <Separator />

      <BenefitBrowser planId={plan.id} tierId={selectedTierId} />
    </div>
  );
};

interface InsurancePlanDetailsPanelProps {
  selectedInsurances: {
    sequence: number;
    focal: boolean;
    policy: Policy;
  }[];
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export const InsurancePlanDetailsPanel: FC<InsurancePlanDetailsPanelProps> = ({
  selectedInsurances,
  collapsible = false,
  defaultCollapsed = false,
}) => {
  const [collapsed, setCollapsed] = useState(collapsible && defaultCollapsed);

  if (selectedInsurances.length === 0) {
    return (
      <Card>
        <CardHeader className="p-4">
          <CardTitle>Insurance Plan Details</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <EmptyState
            icon={<ShieldIcon className="size-6 text-primary" />}
            title="Select an insurance to view plan details"
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(!collapsed && "flex max-h-[calc(100vh-3rem)] flex-col")}
    >
      <Collapsible
        open={!collapsed}
        onOpenChange={(open) => setCollapsed(!open)}
        className={cn(!collapsed && "flex min-h-0 flex-1 flex-col")}
      >
        <CardHeader className="shrink-0 p-4 pb-3">
          <CardTitle>Insurance Plan Details</CardTitle>
          <CardDescription>
            {selectedInsurances.length} insurance
            {selectedInsurances.length !== 1 ? "s" : ""} selected
          </CardDescription>
          {collapsible && (
            <CardAction>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={collapsed ? "Expand panel" : "Minimize panel"}
                >
                  <ChevronDownIcon
                    className={cn(
                      "text-muted-foreground transition-transform",
                      collapsed && "-rotate-90"
                    )}
                    aria-hidden="true"
                  />
                </Button>
              </CollapsibleTrigger>
            </CardAction>
          )}
        </CardHeader>
        <CollapsibleContent className="flex min-h-0 flex-1 flex-col">
          <CardContent className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-4">
            {selectedInsurances.length === 1 ? (
              <InsurancePlanTabContent insurance={selectedInsurances[0]} />
            ) : (
              <Tabs
                defaultValue={`${selectedInsurances[0].policy.productid}-${selectedInsurances[0].policy.memberid}`}
                className="gap-4"
              >
                <TabsList className="w-full">
                  {selectedInsurances.map((ins) => (
                    <TabsTrigger
                      key={`${ins.policy.productid}-${ins.policy.memberid}`}
                      value={`${ins.policy.productid}-${ins.policy.memberid}`}
                      className="min-w-0"
                    >
                      {ins.focal && (
                        <StarIcon
                          className="size-3.5 fill-current text-amber-600"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{ins.policy.productname}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
                {selectedInsurances.map((ins) => (
                  <TabsContent
                    key={`${ins.policy.productid}-${ins.policy.memberid}`}
                    value={`${ins.policy.productid}-${ins.policy.memberid}`}
                  >
                    <InsurancePlanTabContent insurance={ins} />
                  </TabsContent>
                ))}
              </Tabs>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
