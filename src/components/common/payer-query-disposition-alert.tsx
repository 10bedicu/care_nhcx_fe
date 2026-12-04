import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InfoIcon } from "lucide-react";

import { FC } from "react";
import { ClaimResponse } from "@/types/claim";
import { formatDate } from "@/lib/utils";

interface PayerQueryDispositionAlertProps {
  response: ClaimResponse;
  context: "preauthorization" | "claim";
}

const FALLBACK_MESSAGE =
  "The payer has raised a query. Review the message below and provide the requested information before resubmitting.";

export const PayerQueryDispositionAlert: FC<PayerQueryDispositionAlertProps> = ({
  response,
  context,
}) => {
  const title =
    context === "preauthorization"
      ? "Payer query on pre-authorisation"
      : "Payer query on claim";

  return (
    <Alert variant="warning">
      <InfoIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <div className="whitespace-pre-line wrap-anywhere">
          {response.disposition?.trim() ? response.disposition : FALLBACK_MESSAGE}
        </div>
        {response.created_date && (
          <div className="text-xs">
            Raised on {formatDate(response.created_date)}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
};

export default PayerQueryDispositionAlert;
