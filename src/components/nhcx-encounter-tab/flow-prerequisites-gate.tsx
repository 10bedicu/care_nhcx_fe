import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { ArrowRightIcon, CircleAlertIcon, ShieldXIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FC } from "react";
import { HrefLink } from "@/lib/router";
import { PrerequisiteGroupState } from "./flow-prerequisites";
import { cn } from "@/lib/utils";

type FlowPrerequisitesGateProps = {
  title: string;
  description: string;
  state: PrerequisiteGroupState;
  ageUnknown?: boolean;
  patientUpdateHref?: string;
  isChild?: boolean;
};

// An Alert with a title and a description nudges every svg inside it down to
// meet the title; only the leading icon should move.
const nestedIconClass = "translate-y-0!";

/**
 * Rendered as a direct child of `Alert` (second grid column), not inside
 * `AlertDescription`, which would underline the action links.
 */
function PrerequisiteChecklist({
  pendingItems,
}: {
  pendingItems: PrerequisiteGroupState["checklist"];
}) {
  if (pendingItems.length === 0) return null;

  return (
    <ul className="col-start-2 mt-2 divide-y divide-border rounded-md border bg-background text-foreground">
      {pendingItems.map((item) => (
        <li
          key={item.key}
          className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2">
            <CircleAlertIcon
              className={cn(
                "mt-0.5 size-4 shrink-0 text-destructive",
                nestedIconClass,
              )}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">{item.label}</p>
              <p className="text-xs text-muted-foreground">
                {item.description}
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <HrefLink href={item.actionHref}>
              {item.actionLabel}
              <ArrowRightIcon className={nestedIconClass} />
            </HrefLink>
          </Button>
        </li>
      ))}
    </ul>
  );
}

export const FlowPrerequisitesGate: FC<FlowPrerequisitesGateProps> = ({
  title,
  description,
  state,
  ageUnknown,
  patientUpdateHref,
  isChild,
}) => {
  if (ageUnknown && patientUpdateHref) {
    return (
      <Alert variant="destructive">
        <ShieldXIcon aria-hidden="true" />
        <AlertTitle>Patient date of birth required</AlertTitle>
        <AlertDescription>
          The patient&apos;s date of birth is mandatory to determine PMJAY
          eligibility requirements. Update the patient record to continue.
        </AlertDescription>
        <AlertAction>
          <Button asChild variant="outline" size="sm">
            <HrefLink href={patientUpdateHref}>
              Edit Patient
              <ArrowRightIcon className={nestedIconClass} />
            </HrefLink>
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  const pendingItems = state.checklist.filter((item) => !item.satisfied);

  return (
    <Alert variant="destructive">
      <ShieldXIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {description}
        {isChild !== undefined && (
          <>
            {" "}
            for this {isChild ? "child (6 years and below)" : "adult"}{" "}
            patient.
          </>
        )}
      </AlertDescription>
      <PrerequisiteChecklist pendingItems={pendingItems} />
    </Alert>
  );
};

type FlowPrerequisitesTimelineGateProps = {
  title: string;
  description: string;
  state: PrerequisiteGroupState;
};

export const FlowPrerequisitesTimelineGate: FC<
  FlowPrerequisitesTimelineGateProps
> = ({ title, description, state }) => {
  const pendingItems = state.checklist.filter((item) => !item.satisfied);

  if (pendingItems.length === 0) return null;

  return (
    <Alert variant="destructive">
      <ShieldXIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
      <PrerequisiteChecklist pendingItems={pendingItems} />
    </Alert>
  );
};

export default FlowPrerequisitesGate;
