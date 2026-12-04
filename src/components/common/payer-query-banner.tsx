import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CalendarIcon, MessageCircleQuestionIcon } from "lucide-react";

import { FC } from "react";
import { formatDate } from "@/lib/utils";

interface PayerQueryBannerProps {
  message?: string;
  createdAt?: string;
  context: "preauthorization" | "claim";
}

const FALLBACK_MESSAGE =
  "The payer raised a query on this request. Review the request and make the necessary changes before resubmitting.";

export const PayerQueryBanner: FC<PayerQueryBannerProps> = ({
  message,
  createdAt,
  context,
}) => {
  const title =
    context === "preauthorization"
      ? "Payer raised a query on this pre-authorisation"
      : "Payer raised a query on this claim";
  return (
    <Alert variant="warning">
      <MessageCircleQuestionIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <div className="whitespace-pre-line wrap-anywhere">
          {message?.trim() ? message : FALLBACK_MESSAGE}
        </div>
        {createdAt && (
          <div className="flex items-center gap-1.5 text-xs">
            {/* The Alert nudges every svg inside it down; only its leading icon should move. */}
            <CalendarIcon
              className="size-3.5 shrink-0 translate-y-0!"
              aria-hidden="true"
            />
            <span>Raised on {formatDate(createdAt)}</span>
          </div>
        )}
        <div className="text-xs">
          Update the form below to address the query and resubmit.
        </div>
      </AlertDescription>
    </Alert>
  );
};

export default PayerQueryBanner;
