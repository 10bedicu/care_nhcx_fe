import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  FingerprintIcon,
  RepeatIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { FC, useMemo, useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { BiometricVerificationDialog } from "@/components/common/biometric-verification-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Claim } from "@/types/claim";
import { ClaimConsentStage } from "@/types/claim_consent";
import { Encounter } from "@/types/encounter";
import { HrefLink } from "@/lib/router";
import { Patient } from "@/types/patient";
import { apis } from "@/apis";
import { isEncounterDischarged } from "./flow";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface CyclicalConsentPanelProps {
  encounter: Encounter;
  patient: Patient;
  preAuth: Claim;
}

const toISTDateString = (date: string | Date) =>
  new Date(date).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export const CyclicalConsentPanel: FC<CyclicalConsentPanelProps> = ({
  encounter,
  patient,
  preAuth,
}) => {
  const queryClient = useQueryClient();
  const [dialogStage, setDialogStage] = useState<ClaimConsentStage | null>(
    null,
  );

  const payerId = useMemo(() => {
    const focal =
      preAuth.insurance?.find((i) => i.focal) ?? preAuth.insurance?.[0];
    return focal?.policy.payerid ?? "";
  }, [preAuth]);

  const { data: abhaNumber } = useQuery({
    queryKey: ["abhaNumber", patient?.id],
    queryFn: () => apis.abhaNumber.get(patient.id),
    enabled: !!patient?.id,
  });

  const checkInQuery = useQuery({
    queryKey: [
      "cycle-consent",
      encounter?.id,
      payerId,
      "preauthorization" satisfies ClaimConsentStage,
    ],
    queryFn: () =>
      apis.claimConsent.lookup({
        payer_id: payerId,
        encounter_id: encounter.id,
        stage: "preauthorization",
      }),
    enabled: !!encounter?.id && !!payerId,
    retry: false,
  });

  const checkOutQuery = useQuery({
    queryKey: [
      "cycle-consent",
      encounter?.id,
      payerId,
      "claim" satisfies ClaimConsentStage,
    ],
    queryFn: () =>
      apis.claimConsent.lookup({
        payer_id: payerId,
        encounter_id: encounter.id,
        stage: "claim",
      }),
    enabled: !!encounter?.id && !!payerId,
    retry: false,
  });

  const checkIn = checkInQuery.data?.id ? checkInQuery.data : undefined;
  const checkOut = checkOutQuery.data?.id ? checkOutQuery.data : undefined;

  const { data: cycleConsents } = useQuery({
    queryKey: ["claim-consents", "by-claim", preAuth.id],
    queryFn: () => apis.claimConsent.list({ claim: preAuth.id }),
    enabled: !!preAuth.id,
  });

  const cycleNumber = useMemo(() => {
    const consents = cycleConsents?.results ?? [];
    const cycleByEncounter = new Map<string, number>();
    let maxCycle = 0;
    for (const consent of consents) {
      const encounterId = consent.encounter;
      if (!encounterId || consent.cycle == null) continue;
      if (!cycleByEncounter.has(encounterId)) {
        cycleByEncounter.set(encounterId, consent.cycle);
      }
      maxCycle = Math.max(maxCycle, consent.cycle);
    }

    const current = cycleByEncounter.get(encounter.id);
    if (current != null) {
      return current;
    }

    return maxCycle + 1;
  }, [cycleConsents, encounter.id]);

  const isNewCycleBlockedToday = useMemo(() => {
    const consents = cycleConsents?.results ?? [];
    const hasOwnConsent = consents.some(
      (consent) => consent.encounter === encounter.id && consent.cycle != null,
    );
    if (hasOwnConsent || encounter.id === preAuth.encounter) {
      return false;
    }
    const today = toISTDateString(new Date());
    return consents.some(
      (consent) =>
        consent.cycle != null &&
        consent.cycle > 0 &&
        consent.encounter !== encounter.id &&
        consent.created_date &&
        toISTDateString(consent.created_date) === today,
    );
  }, [cycleConsents, encounter.id, preAuth.encounter]);

  const patientDischarged = isEncounterDischarged(encounter.status);
  const preAuthRef = preAuth.latest_response?.pre_auth_ref;

  const invalidateConsent = (stage: ClaimConsentStage) => {
    queryClient.invalidateQueries({
      queryKey: ["cycle-consent", encounter.id, payerId, stage],
    });
  };

  return (
    <>
      <Card className="flex flex-col gap-4 p-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <RepeatIcon className="size-5" aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="text-base font-semibold">
              Cyclical procedure: Cycle {cycleNumber}
            </h3>
            <p className="text-sm text-muted-foreground">
              A pre-authorization
              {preAuthRef ? ` (ref ${preAuthRef})` : ""} raised on an earlier
              cycle covers this encounter. Capture the biometric consent for
              this cycle at check-in and check-out, then raise the final claim.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <ConsentTile
            label="Check-in consent"
            capturedAt={checkIn?.created_date}
            loading={checkInQuery.isFetching && !checkInQuery.data}
            onCapture={() => setDialogStage("preauthorization")}
            disabled={isNewCycleBlockedToday}
          />
          <ConsentTile
            label="Check-out consent"
            capturedAt={checkOut?.created_date}
            loading={checkOutQuery.isFetching && !checkOutQuery.data}
            onCapture={() => setDialogStage("claim")}
            disabled={isNewCycleBlockedToday}
          />
        </div>

        {isNewCycleBlockedToday && (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertDescription>
              A cycle&apos;s consent was already captured today. Only one cycle
              can be captured per day — please capture this cycle&apos;s
              consent tomorrow.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          {!patientDischarged && (
            <span className="text-xs text-muted-foreground">
              Discharge the patient to enable the final claim.
            </span>
          )}
          {patientDischarged ? (
            <Button asChild size="sm">
              <HrefLink
                href={`claims/new?use=claim&claim=${preAuth.id}&related=${preAuth.id}`}
              >
                Proceed to Final Claim
                <ArrowRightIcon />
              </HrefLink>
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button size="sm" className="w-full" disabled>
                    Proceed to Final Claim
                    <ArrowRightIcon />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                The patient must be discharged before the final claim can be
                raised.
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </Card>

      {dialogStage && payerId && (
        <BiometricVerificationDialog
          open={!!dialogStage}
          onOpenChange={(open) => {
            if (!open) setDialogStage(null);
          }}
          encounterId={encounter.id}
          abhaNumber={abhaNumber?.abha_number ?? ""}
          payerId={payerId}
          process={dialogStage === "preauthorization" ? "Preauth" : "Discharge"}
          claim={preAuth.id}
          onVerifySuccess={() => {
            invalidateConsent(dialogStage);
            setDialogStage(null);
          }}
        />
      )}
    </>
  );
};

interface ConsentTileProps {
  label: string;
  capturedAt?: string;
  loading?: boolean;
  onCapture: () => void;
  disabled?: boolean;
}

const ConsentTile: FC<ConsentTileProps> = ({
  label,
  capturedAt,
  loading,
  onCapture,
  disabled,
}) => {
  const captured = !!capturedAt;
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/50 px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {loading ? (
          <p className="text-xs text-muted-foreground">Checking…</p>
        ) : captured ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2Icon
              className="size-3.5 shrink-0 text-green-600"
              aria-hidden="true"
            />
            Captured {new Date(capturedAt!).toLocaleString()}
          </p>
        ) : (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <ClockIcon
              className="size-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            Not captured yet
          </p>
        )}
      </div>
      <Button
        size="sm"
        variant={captured ? "outline" : "secondary"}
        className="shrink-0"
        onClick={onCapture}
        disabled={disabled}
      >
        <FingerprintIcon />
        {captured ? "Recapture" : "Capture"}
      </Button>
    </div>
  );
};
