import {
  Building2Icon,
  CheckCircle2Icon,
  HashIcon,
  LockIcon,
  type LucideIcon,
  ScanLineIcon,
  UmbrellaIcon,
  UserIcon,
} from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { useEffect, useState } from "react";

import { Checkbox } from "../ui/checkbox";
import { Policy } from "@/types/policy";
import { UseFormReturn } from "react-hook-form";
import { apis } from "@/apis";
import { resolvePmjayMemberId } from "@/components/nhcx-encounter-tab/flow-prerequisites";
import { cn } from "@/lib/utils";
import { createCoverageEligibilityRequestFormSchema } from "./schema";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";

interface CoverageEligibilityRequestInsuranceSectionProps {
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
  /**
   * When true the search UI is hidden and the selected insurances are shown
   * as non-interactive read-only cards. Used for non-validation CE forms
   * where insurance is derived from a linked record.
   */
  readOnly?: boolean;
}

type SearchParams = {
  identifiertype: "AbhaNumber" | "MobileNo" | "MemberId";
  identifiervalue: string;
};

const policyGridClass = "grid gap-4 sm:grid-cols-2";

export function CoverageEligibilityRequestInsuranceSection({
  form,
  readOnly = false,
}: CoverageEligibilityRequestInsuranceSectionProps) {
  const [activeTab, setActiveTab] = useState<PolicyIdentifierTab>("abha");
  const [mobileInput, setMobileInput] = useState("");
  const [memberIdInput, setMemberIdInput] = useState("");
  const [searchParams, setSearchParams] = useState<SearchParams | null>(null);

  const patientId = form.watch("patient");
  const facilityId = form.watch("facility");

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

  const { mutate: runDiscovery, isPending: isDiscovering } = useMutation({
    mutationFn: async (policy: Policy) => {
      const created = await apis.coverageEligibilityRequest.create({
        status: "active",
        priority: "normal",
        purpose: ["discovery"],
        facility: facilityId,
        patient: patientId,
        supporting_info: [],
        insurance: [{ sequence: 1, focal: true, policy }],
        item: [],
      });
      await apis.coverageEligibilityRequest.check(created.id);
      return created;
    },
    onSuccess: () => {
      toast.success("Policy discovery submitted to payer");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to run policy discovery");
    },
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
              Insurance derived from the linked coverage eligibility.
            </p>
          </div>
        </div>

        {selectedInsurances.length === 0 ? (
          <EmptyState
            icon={
              <UmbrellaIcon
                className="size-6 text-primary"
                aria-hidden="true"
              />
            }
            title="No insurance selected."
          />
        ) : (
          <div className={policyGridClass}>
            {selectedInsurances.map((ins) => (
              <ReadOnlyPolicyCard
                key={ins.policy.sno}
                policy={ins.policy}
                isFocal={ins.focal}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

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
        onDiscover={(policy) => runDiscovery(policy)}
        isDiscovering={isDiscovering}
      />

      {isPoliciesLoading && <InlineLoading label="Searching policies…" />}

      <FormField
        control={form.control}
        name="insurance"
        render={() => (
          <FormItem>
            <FormControl>
              <div className={cn(policyGridClass, "empty:hidden")}>
                {policies?.map((policy, index) => (
                  <PolicyCard
                    key={`api-${index}`}
                    policy={policy}
                    index={index + 1}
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
              policies?.length === 0 && (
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
            {activeTab === "memberId" &&
              !isPoliciesLoading &&
              !!searchParams &&
              (!!policiesError || policies?.length === 0) && (
                <div className="flex flex-col gap-2 rounded-md border bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    Can't find the policy with this member ID?
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleTabChange("manual")}
                  >
                    Search manually with a payer
                  </Button>
                </div>
              )}
            <FormMessage />
          </FormItem>
        )}
      />
    </section>
  );
}

const PolicyField = ({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null;
}) => (
  <div className="flex min-w-0 items-start gap-2">
    <Icon
      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium wrap-anywhere">{value}</dd>
    </div>
  </div>
);

const PolicyDetails = ({ policy }: { policy: Policy }) => (
  <dl className="grid grid-cols-2 gap-3">
    <PolicyField icon={HashIcon} label="S.No" value={policy.sno} />
    <PolicyField
      icon={ScanLineIcon}
      label="Product ID"
      value={policy.productid}
    />
    <PolicyField icon={UserIcon} label="Member ID" value={policy.memberid} />
    <PolicyField icon={Building2Icon} label="Payer ID" value={policy.payerid} />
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
  index: number;
  form: UseFormReturn<
    z.infer<typeof createCoverageEligibilityRequestFormSchema>
  >;
};

const PolicyCard = ({ policy, index, form }: PolicyCardProps) => {
  const selectedInsurance = form
    .watch("insurance")
    ?.find((insurance) => insurance.sequence === index);

  const isSelected = !!selectedInsurance;
  const isFocal = selectedInsurance?.focal;

  const togglePolicySelection = () => {
    if (isSelected) {
      form.setValue(
        "insurance",
        form
          .getValues("insurance")
          .filter((insurance) => insurance.sequence !== index),
        { shouldValidate: true, shouldDirty: true }
      );
    } else {
      const currentInsurances = form.getValues("insurance") ?? [];
      const hasFocal = currentInsurances.some((insurance) => insurance.focal);
      form.setValue(
        "insurance",
        [
          ...currentInsurances,
          {
            sequence: index,
            policy: policy,
            focal: !hasFocal,
          },
        ],
        { shouldValidate: true, shouldDirty: true }
      );
    }
  };

  const handleFocalPolicyChange = (focal: boolean) => {
    form.setValue(
      "insurance",
      form
        .getValues("insurance")
        .map((insurance) =>
          insurance.sequence === index
            ? { ...insurance, focal }
            : { ...insurance, focal: focal ? false : insurance.focal }
        ),
      { shouldValidate: true, shouldDirty: true }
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
              id={`focal-${index}`}
              checked={isFocal}
              onCheckedChange={handleFocalPolicyChange}
            />
            <Label htmlFor={`focal-${index}`}>Focal Policy</Label>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
