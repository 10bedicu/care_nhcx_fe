import {
  ArrowLeftIcon,
  CreditCardIcon,
  PhoneIcon,
  ScanLineIcon,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMemo, useState } from "react";

import Autocomplete from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ParticipantSummary } from "@/types/participant";
import { Policy } from "@/types/policy";
import { Spinner } from "@/components/ui/spinner";
import { apis } from "@/apis";
import { useQuery } from "@tanstack/react-query";

export type PolicyIdentifierTab = "abha" | "mobile" | "memberId" | "manual";

const HARDCODED_PAYERS: ParticipantSummary[] = [
  {
    participantcode: "1518@hcx",
    participantname: "PMJAY",
    address: null,
    state: "Telangana",
  },
];

function formatGatewayDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

interface PolicyLookupTabsProps {
  abhaValue: string;
  mobileValue: string;
  memberIdValue: string;
  onMobileChange: (value: string) => void;
  onMemberIdChange: (value: string) => void;
  activeTab: PolicyIdentifierTab;
  onTabChange: (tab: PolicyIdentifierTab) => void;
  onSearch: () => void;
  isLoading?: boolean;
  onDiscover?: (policy: Policy) => void;
  isDiscovering?: boolean;
}

export function PolicyLookupTabs({
  abhaValue,
  mobileValue,
  memberIdValue,
  onMobileChange,
  onMemberIdChange,
  activeTab,
  onTabChange,
  onSearch,
  isLoading = false,
  onDiscover,
  isDiscovering = false,
}: PolicyLookupTabsProps) {
  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => onTabChange(v as PolicyIdentifierTab)}
      className="gap-3"
    >
      {/* Icons are hidden below `sm` so the three labels fit a phone width. */}
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="abha">
          <ScanLineIcon className="hidden sm:block" aria-hidden="true" />
          ABHA Number
        </TabsTrigger>
        <TabsTrigger value="mobile">
          <PhoneIcon className="hidden sm:block" aria-hidden="true" />
          Mobile Number
        </TabsTrigger>
        <TabsTrigger value="memberId">
          <CreditCardIcon className="hidden sm:block" aria-hidden="true" />
          Member ID
        </TabsTrigger>
      </TabsList>

      <TabsContent value="abha">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Input
              id="abha-input"
              aria-label="ABHA Number"
              value={abhaValue}
              disabled
              placeholder="No ABHA number linked"
              className="flex-1"
            />
            {isLoading && activeTab === "abha" && (
              <Spinner className="mx-2 shrink-0 text-muted-foreground" />
            )}
          </div>
          {!abhaValue && (
            <p className="text-xs text-muted-foreground">
              No ABHA number is linked to this patient.
            </p>
          )}
        </div>
      </TabsContent>

      <TabsContent value="mobile">
        <div className="flex items-center gap-2">
          <Input
            id="mobile-input"
            aria-label="Mobile Number"
            value={mobileValue}
            onChange={(e) => onMobileChange(e.target.value)}
            placeholder="Enter mobile number"
            className="flex-1"
          />
          <Button
            type="button"
            onClick={onSearch}
            disabled={!mobileValue || isLoading}
            loading={isLoading}
          >
            Search
          </Button>
        </div>
      </TabsContent>

      <TabsContent value="memberId">
        <div className="flex items-center gap-2">
          <Input
            id="memberid-input"
            aria-label="Member ID"
            value={memberIdValue}
            onChange={(e) => onMemberIdChange(e.target.value)}
            placeholder="Enter member ID"
            className="flex-1"
          />
          <Button
            type="button"
            onClick={onSearch}
            disabled={!memberIdValue || isLoading}
            loading={isLoading}
          >
            Search
          </Button>
        </div>
      </TabsContent>

      {onDiscover && (
        <TabsContent value="manual">
          <PayerDiscoveryEntry
            abhaValue={abhaValue}
            mobileValue={mobileValue}
            initialMemberId={memberIdValue}
            onDiscover={onDiscover}
            isDiscovering={isDiscovering}
            onBack={() => onTabChange("memberId")}
          />
        </TabsContent>
      )}
    </Tabs>
  );
}

interface PayerDiscoveryEntryProps {
  abhaValue: string;
  mobileValue: string;
  initialMemberId: string;
  onDiscover: (policy: Policy) => void;
  isDiscovering: boolean;
  onBack: () => void;
}

function PayerDiscoveryEntry({
  abhaValue,
  mobileValue,
  initialMemberId,
  onDiscover,
  isDiscovering,
  onBack,
}: PayerDiscoveryEntryProps) {
  const [payerCode, setPayerCode] = useState("");
  const [policyNumber, setPolicyNumber] = useState(initialMemberId);

  // Query a wide date window so the full registry is returned; the gateway
  // requires both bounds in dd/MM/yyyy format.
  const dateRange = useMemo(
    () => ({
      fromdate: "01/01/2020",
      todate: formatGatewayDate(new Date()),
    }),
    [],
  );

  const { data: govParticipantsRaw, isFetching: isGovParticipantsLoading } =
    useQuery({
      queryKey: [
        "participants",
        "PAYER",
        "GOV",
        dateRange.fromdate,
        dateRange.todate,
      ],
      queryFn: () =>
        apis.gateway.participants({
          role: "PAYER",
          fromdate: dateRange.fromdate,
          todate: dateRange.todate,
          entitytype: "GOV",
        }),
    });

  const { data: pvtParticipantsRaw, isFetching: isPvtParticipantsLoading } =
    useQuery({
      queryKey: [
        "participants",
        "PAYER",
        "PVT",
        dateRange.fromdate,
        dateRange.todate,
      ],
      queryFn: () =>
        apis.gateway.participants({
          role: "PAYER",
          fromdate: dateRange.fromdate,
          todate: dateRange.todate,
          entitytype: "PVT",
        }),
    });

  const isParticipantsLoading =
    isGovParticipantsLoading || isPvtParticipantsLoading;

  const payerOptions = useMemo(() => {
    const apiParticipants: ParticipantSummary[] = [
      govParticipantsRaw,
      pvtParticipantsRaw,
    ].flatMap((raw) =>
      Array.isArray(raw?.participantdetails) ? raw.participantdetails : [],
    );
    const seen = new Set<string>();
    const uniqueParticipants = apiParticipants.filter((p) => {
      if (seen.has(p.participantcode)) return false;
      seen.add(p.participantcode);
      return true;
    });
    const extras = HARDCODED_PAYERS.filter(
      (p) => !seen.has(p.participantcode),
    );
    return [...extras, ...uniqueParticipants].map((participant) => ({
      value: participant.participantcode,
      label: `${participant.participantname} (${participant.participantcode})`,
    }));
  }, [govParticipantsRaw, pvtParticipantsRaw]);

  const canSubmit = !!payerCode && !!policyNumber.trim() && !isDiscovering;

  const handleDiscover = () => {
    if (!canSubmit) return;
    onDiscover({
      sno: `discovery-${Date.now()}`,
      abhanumber: abhaValue,
      mobilenumber: mobileValue,
      memberid: policyNumber.trim(),
      payerid: payerCode,
      productid: null,
      productname: "",
      processingid: payerCode,
      policy_period: null,
    });
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-muted/50 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs text-muted-foreground">
          No policies were found for this member ID. Pick a payer and confirm
          the member ID from the beneficiary's card to discover coverage
          directly with the payer.
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0"
          onClick={onBack}
        >
          <ArrowLeftIcon aria-hidden="true" />
          Back
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="discovery-payer">
            Payer <span className="text-destructive">*</span>
          </Label>
          <Autocomplete
            id="discovery-payer"
            options={payerOptions}
            value={payerCode}
            onChange={setPayerCode}
            isLoading={isParticipantsLoading}
            placeholder={
              isParticipantsLoading ? "Loading payers…" : "Select payer"
            }
            noOptionsMessage="No payers found"
            align="start"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="discovery-policy-number">
            Member ID <span className="text-destructive">*</span>
          </Label>
          <Input
            id="discovery-policy-number"
            value={policyNumber}
            onChange={(e) => setPolicyNumber(e.target.value)}
            placeholder="Enter member ID from the beneficiary card"
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button
          type="button"
          className="w-full sm:w-auto"
          onClick={handleDiscover}
          disabled={!canSubmit}
          loading={isDiscovering}
        >
          {isDiscovering ? "Discovering…" : "Discover Policies"}
        </Button>
      </div>
    </div>
  );
}
