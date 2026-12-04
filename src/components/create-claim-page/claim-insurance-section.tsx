import {
  Building2Icon,
  CheckCircle2Icon,
  HashIcon,
  LockIcon,
  ScanLineIcon,
  UmbrellaIcon,
  UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form";
import {
  PolicyIdentifierTab,
  PolicyLookupTabs,
} from "@/components/common/policy-lookup-tabs";
import { InlineLoading } from "@/components/common/loading-spinner";
import { useEffect, useState } from "react";

import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";
import { Policy } from "@/types/policy";
import { UseFormReturn } from "react-hook-form";
import { apis } from "@/apis";
import { cn } from "@/lib/utils";
import { resolvePmjayMemberId } from "@/components/nhcx-encounter-tab/flow-prerequisites";
import { createClaimFormSchema } from "./schema";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

interface ClaimInsuranceSectionProps {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  /**
   * When true the search UI is hidden and the selected insurances are shown
   * as non-interactive read-only cards. Used when insurance is derived from
   * a linked CE:AR or previous claim.
   */
  readOnly?: boolean;
}

type SearchParams = {
  identifiertype: "AbhaNumber" | "MobileNo" | "MemberId";
  identifiervalue: string;
};

export function ClaimInsuranceSection({ form, readOnly = false }: ClaimInsuranceSectionProps) {
  const [activeTab, setActiveTab] = useState<PolicyIdentifierTab>("abha");
  const [mobileInput, setMobileInput] = useState("");
  const [memberIdInput, setMemberIdInput] = useState("");
  const [searchParams, setSearchParams] = useState<SearchParams | null>(null);

  const patientId = form.watch("patient");

  const { data: abhaNumber, isFetching: isAbhaLoading } = useQuery({
    queryKey: ["abhaNumber", patientId],
    queryFn: () => apis.abhaNumber.get(patientId),
    enabled: !!patientId && !readOnly,
  });

  const { data: patient } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => apis.patient.get(patientId),
    enabled: !!patientId && !readOnly,
  });

  const pmjayMemberId = patient ? resolvePmjayMemberId(patient) : undefined;

  useEffect(() => {
    if (readOnly) return;
    if (abhaNumber?.mobile) {
      setMobileInput(abhaNumber.mobile);
    }
  }, [abhaNumber?.mobile, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    if (pmjayMemberId) {
      setMemberIdInput(pmjayMemberId);
    }
  }, [pmjayMemberId, readOnly]);

  useEffect(() => {
    if (readOnly) return;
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
  }, [activeTab, abhaNumber, readOnly]);

  const handleTabChange = (tab: PolicyIdentifierTab) => {
    setActiveTab(tab);
    setSearchParams(null);
  };

  const handleSearch = () => {
    if (activeTab === "mobile" && mobileInput) {
      setSearchParams({ identifiertype: "MobileNo", identifiervalue: mobileInput });
    } else if (activeTab === "memberId" && memberIdInput) {
      setSearchParams({ identifiertype: "MemberId", identifiervalue: memberIdInput });
    }
  };

  const {
    data: policies,
    isFetching: isPoliciesLoading,
    error: policiesError,
  } = useQuery({
    queryKey: ["policies", searchParams],
    queryFn: () => apis.gateway.policies(searchParams!),
    enabled: !!searchParams && !readOnly,
    retry: false,
  });

  const selectedInsurances = form.watch("insurance") ?? [];

  if (readOnly) {
    return (
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold">Insurance</h3>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <LockIcon className="size-3" aria-hidden="true" />
                Read-only
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Insurance derived from the linked record.
            </p>
          </div>
        </div>

        <FormField
          control={form.control}
          name="insurance"
          render={() => (
            <FormItem>
              <FormControl>
                {selectedInsurances.length === 0 ? (
                  <div>
                    <EmptyState
                      icon={
                        <UmbrellaIcon
                          className="size-6 text-primary"
                          aria-hidden="true"
                        />
                      }
                      title="No insurance selected."
                    />
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {selectedInsurances.map((ins) => (
                      <ReadOnlyPolicyCard
                        key={ins.policy.sno}
                        policy={ins.policy}
                        isFocal={ins.focal}
                      />
                    ))}
                  </div>
                )}
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </section>
    );
  }

  // Policies that were prefilled but never returned by the lookup — render them
  // as already-selected so the user does not have to re-search.
  const prefilledPolicies = selectedInsurances
    .map((ins) => ins.policy)
    .filter((policy) => !policies?.some((p) => p.sno === policy.sno));

  const displayedPolicies = [
    ...(policies ?? []),
    ...prefilledPolicies,
  ];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-lg font-semibold">Select insurances</h3>
          <p className="text-sm text-muted-foreground">
            Select the insurances that are applicable to the claim.
          </p>
        </div>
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
      />

      {isPoliciesLoading && <InlineLoading label="Searching policies…" />}

      <FormField
        control={form.control}
        name="insurance"
        render={() => (
          <FormItem>
            <FormControl>
              <div className="grid gap-4 empty:hidden sm:grid-cols-2">
                {displayedPolicies.map((policy, index) => (
                  <PolicyCard
                    key={policy.sno ?? index}
                    policy={policy}
                    form={form}
                  />
                ))}
              </div>
            </FormControl>
            {!isPoliciesLoading && policiesError && (
              <p className="text-sm text-destructive">
                {policiesError.message || "Failed to fetch policies"}
              </p>
            )}
            {!isPoliciesLoading &&
              !policiesError &&
              !!searchParams &&
              policies?.length === 0 &&
              displayedPolicies.length === 0 && (
                <EmptyState
                  icon={
                    <UmbrellaIcon
                      className="size-6 text-primary"
                      aria-hidden="true"
                    />
                  }
                  title="No policies found"
                />
              )}
            <FormMessage />
          </FormItem>
        )}
      />
    </section>
  );
}

const PolicyDetails = ({ policy }: { policy: Policy }) => (
  <dl className="grid grid-cols-2 gap-3">
    <div className="flex min-w-0 items-start gap-2">
      <HashIcon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">S.No</dt>
        <dd className="text-sm font-medium wrap-anywhere">{policy.sno}</dd>
      </div>
    </div>

    <div className="flex min-w-0 items-start gap-2">
      <ScanLineIcon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Product ID</dt>
        <dd className="text-sm font-medium wrap-anywhere">
          {policy.productid}
        </dd>
      </div>
    </div>

    <div className="flex min-w-0 items-start gap-2">
      <UserIcon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Member ID</dt>
        <dd className="text-sm font-medium wrap-anywhere">{policy.memberid}</dd>
      </div>
    </div>

    <div className="flex min-w-0 items-start gap-2">
      <Building2Icon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Payer ID</dt>
        <dd className="text-sm font-medium wrap-anywhere">{policy.payerid}</dd>
      </div>
    </div>
  </dl>
);

type ReadOnlyPolicyCardProps = {
  policy: Policy;
  isFocal: boolean;
};

const ReadOnlyPolicyCard = ({ policy, isFocal }: ReadOnlyPolicyCardProps) => (
  <Card size="sm" className="border-primary ring-1 ring-primary">
    <CardHeader>
      <CardTitle className="min-w-0 wrap-anywhere">
        {policy.productname}
      </CardTitle>
      {isFocal && (
        <CardAction>
          <Badge variant="primary" size="sm">
            <CheckCircle2Icon aria-hidden="true" />
            Focal
          </Badge>
        </CardAction>
      )}
    </CardHeader>

    <CardContent>
      <PolicyDetails policy={policy} />
    </CardContent>
  </Card>
);

type PolicyCardProps = {
  policy: Policy;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
};

const PolicyCard = ({ policy, form }: PolicyCardProps) => {
  const selectedInsurances = form.watch("insurance") ?? [];
  const selectedInsurance = selectedInsurances.find(
    (insurance) => insurance.policy.sno === policy.sno
  );

  const isSelected = !!selectedInsurance;
  const isFocal = selectedInsurance?.focal;

  const togglePolicySelection = () => {
    if (isSelected) {
      form.setValue(
        "insurance",
        selectedInsurances.filter(
          (insurance) => insurance.policy.sno !== policy.sno
        )
      );
    } else {
      const existingSeqs = selectedInsurances.map((i) => i.sequence);
      const nextSeq = Math.max(0, ...existingSeqs) + 1;
      form.setValue("insurance", [
        ...selectedInsurances,
        {
          sequence: nextSeq,
          policy: policy,
          focal: false,
        },
      ]);
    }
  };

  const handleFocalPolicyChange = (focal: boolean) => {
    form.setValue(
      "insurance",
      selectedInsurances.map((insurance) =>
        insurance.policy.sno === policy.sno
          ? { ...insurance, focal }
          : { ...insurance, focal: focal ? false : insurance.focal }
      )
    );
  };

  return (
    <Card
      key={policy.sno}
      size="sm"
      className={cn(
        "cursor-pointer transition-colors",
        isSelected ? "border-primary ring-1 ring-primary" : "hover:bg-muted/50",
      )}
      onClick={togglePolicySelection}
    >
      <CardHeader>
        <CardTitle className="min-w-0 wrap-anywhere">
          {policy.productname}
        </CardTitle>
        {isSelected && (
          <CardAction>
            <CheckCircle2Icon
              className="size-5 text-primary"
              aria-hidden="true"
            />
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <PolicyDetails policy={policy} />
        {isSelected && (
          <div
            className="flex items-center gap-2 border-t pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <Checkbox
              id={`focal-${policy.sno}`}
              checked={isFocal}
              onCheckedChange={handleFocalPolicyChange}
            />
            <Label htmlFor={`focal-${policy.sno}`}>Focal Policy</Label>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
