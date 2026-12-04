import { ShieldCheckIcon } from "lucide-react";
import { FC, useState } from "react";

import { NhcxScope } from "@/components/nhcx-scope";
import {
  PolicyVerificationContext,
  PolicyVerificationForm,
} from "@/components/policy-verification/policy-verification-form";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Patient } from "@/types/patient";

type PatientHomePolicyVerificationProps = {
  patient: Patient;
  facilityId?: string;
  className?: string;
};

const PatientHomePolicyVerification: FC<PatientHomePolicyVerificationProps> = ({
  patient,
  facilityId,
  className,
}) => {
  const [open, setOpen] = useState(false);

  if (!facilityId) {
    return null;
  }

  const context: PolicyVerificationContext = {
    scope: "patient",
    patientId: patient.id,
    facilityId,
  };

  return (
    <NhcxScope>
      {/*
       * A tile in the host's quick-actions grid, beside its own `QuickAction`
       * tiles (care_fe pages/Encounters/tabs/overview/quick-actions.tsx). The
       * classes are the host's, palette colours included, so the tiles match.
       */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-auto w-full min-w-0 flex-1 flex-row items-center justify-start gap-1.25 rounded-lg bg-white p-1 pb-2 text-left whitespace-normal shadow outline-0 transition hover:bg-muted-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:flex-col md:items-stretch md:text-center",
          className,
        )}
      >
        <span className="relative flex shrink-0 items-center justify-center rounded-t-md rounded-b-lg bg-white py-0 md:w-full md:bg-gray-100 md:py-3">
          <span className="mx-auto flex size-9 shrink-0 items-center justify-center rounded-xl bg-white p-2 shadow-none md:shadow">
            <ShieldCheckIcon
              className="size-5 text-teal-700"
              aria-hidden="true"
            />
          </span>
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-start gap-1 md:w-full md:justify-center">
          <span className="min-w-0 text-sm leading-5 font-semibold">
            Verify Policy
          </span>
        </span>
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent size="lg" className="overflow-hidden">
          <SheetHeader>
            <SheetTitle>Policy Verification</SheetTitle>
            <SheetDescription>
              Look up a policy and tap to verify. Results from the last 3 hours
              can be reused when starting a claim.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            <PolicyVerificationForm
              context={context}
              embedded
              skipSaveForVerification
            />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </NhcxScope>
  );
};

export default PatientHomePolicyVerification;
