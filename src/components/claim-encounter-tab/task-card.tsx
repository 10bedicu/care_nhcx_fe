import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Communication, CommunicationRequest } from "@/types/communication";

import AcknowledgePaymentModal from "./acknowledge-payment-modal";
import { ClaimResponse } from "@/types/claim";
import CommunicationReplyModal from "./communication-reply-modal";
import { FC, ReactNode } from "react";
import {
  AlertTriangleIcon,
  BanIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileTextIcon,
  HashIcon,
  IndianRupeeIcon,
  type LucideIcon,
  RotateCcwIcon,
  XCircleIcon,
} from "lucide-react";
import { PaymentNotice } from "@/types/payment";
import { Task } from "@/types/task";
import { formatCurrency, formatDate } from "@/lib/utils";

interface TaskCardProps {
  task: Task;
}

// Raw FHIR status codes (Task / Communication / PaymentNotice) → badge colour.
const STATUS_BADGE_VARIANT: Record<string, BadgeVariant> = {
  completed: "green",
  accepted: "green",
  active: "green",
  requested: "amber",
  received: "amber",
  ready: "amber",
  "on-hold": "amber",
  preparation: "amber",
  "in-progress": "blue",
  rejected: "destructive",
  failed: "destructive",
  "not-done": "destructive",
  stopped: "destructive",
  "entered-in-error": "destructive",
};

const getStatusBadgeVariant = (status?: string | null): BadgeVariant =>
  STATUS_BADGE_VARIANT[status?.toLowerCase() ?? ""] ?? "secondary";

const TaskHeader: FC<{ title: ReactNode; children?: ReactNode }> = ({
  title,
  children,
}) => (
  <div className="flex items-start justify-between gap-2">
    <h4 className="min-w-0 text-sm leading-tight font-semibold wrap-anywhere">
      {title}
    </h4>
    <div className="flex shrink-0 gap-2">{children}</div>
  </div>
);

const TaskMeta: FC<{ label: ReactNode; date?: string }> = ({ label, date }) => (
  <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
    <span className="font-medium">{label}</span>
    <span>{formatDate(date)}</span>
  </div>
);

const CommunicationRequestCard: FC<{ task: Task }> = ({ task }) => {
  const communicationRequest = task.focus as CommunicationRequest;

  return (
    <div className="flex flex-col gap-3">
      <TaskHeader
        title={
          communicationRequest.payload?.[0]?.contentString ||
          communicationRequest.category?.[0]?.text ||
          "Communication Request"
        }
      >
        <Badge variant="outline">
          {communicationRequest.priority || "medium"}
        </Badge>
        <Badge variant={getStatusBadgeVariant(task.status)}>
          {task.status}
        </Badge>
      </TaskHeader>

      {communicationRequest.payload &&
        communicationRequest.payload.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Messages ({communicationRequest.payload.length})
            </p>
            <div className="flex flex-col gap-2">
              {communicationRequest.payload.map((payload, index) => (
                <div
                  key={index}
                  className="rounded-md border border-l-4 bg-muted/50 p-3"
                >
                  <p className="text-sm leading-relaxed">
                    {payload.contentString || "No content available"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

      <TaskMeta
        label="Communication Request"
        date={communicationRequest.created_date}
      />

      <div className="flex justify-end">
        <CommunicationReplyModal communicationRequest={communicationRequest} />
      </div>
    </div>
  );
};

const CommunicationCard: FC<{ task: Task }> = ({ task }) => {
  const communication = task.focus as Communication;

  return (
    <div className="flex flex-col gap-3">
      <TaskHeader
        title={
          communication.payload?.[0]?.content_string ||
          communication.category?.[0]?.display ||
          "Communication"
        }
      >
        <Badge variant="outline">{communication.priority || "medium"}</Badge>
        <Badge variant={getStatusBadgeVariant(communication.status)}>
          {communication.status}
        </Badge>
      </TaskHeader>

      {communication.payload && communication.payload.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Messages ({communication.payload.length})
          </p>
          <div className="flex flex-col gap-2">
            {communication.payload.map((payload, index) => (
              <div key={index} className="rounded-md border bg-muted/50 p-3">
                <p className="text-sm leading-relaxed">
                  {payload.content_string || "No content available"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <TaskMeta label="Communication" date={communication.created_date} />
    </div>
  );
};

const DefaultTaskCard: FC<{ task: Task }> = ({ task }) => {
  return (
    <div className="flex flex-col gap-3">
      <TaskHeader title={task.description || "Task"}>
        <Badge variant="outline">{task.priority || "medium"}</Badge>
        <Badge variant={getStatusBadgeVariant(task.status)}>
          {task.status}
        </Badge>
      </TaskHeader>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {task.description || "Task requires attention"}
      </p>

      <TaskMeta label="Task" date={task.created_date} />
    </div>
  );
};

const PaymentNoticeRequestCard: FC<{ task: Task }> = ({ task }) => {
  const paymentNotice = task.focus as PaymentNotice;

  const formatCurrency = (
    amount: number | undefined,
    currency: string = "INR"
  ) => {
    if (amount === undefined) return "N/A";
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency,
    }).format(amount);
  };

  return (
    <div className="flex flex-col gap-3">
      <TaskHeader title="Payment Notice Request">
        <Badge variant={getStatusBadgeVariant(paymentNotice.status)}>
          {paymentNotice.status}
        </Badge>
        <Badge variant={getStatusBadgeVariant(task.status)}>
          {task.status}
        </Badge>
      </TaskHeader>

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-md bg-muted p-2 text-center">
            <p className="text-xs text-muted-foreground">Total Amount</p>
            <p className="text-sm font-semibold wrap-anywhere">
              {paymentNotice.payment_amount
                ? formatCurrency(
                    paymentNotice.payment_amount.value,
                    paymentNotice.payment_amount.currency
                  )
                : "N/A"}
            </p>
          </div>
          <div className="min-w-0 rounded-md bg-muted p-2 text-center">
            <p className="text-xs text-muted-foreground">Payment Date</p>
            <p className="text-sm font-semibold">
              {paymentNotice.payment_date
                ? formatDate(paymentNotice.payment_date)
                : "N/A"}
            </p>
          </div>
        </div>

        {paymentNotice.payment_identifier && (
          <div>
            <p className="text-xs text-muted-foreground">Payment Identifier</p>
            <p className="font-mono text-sm font-medium wrap-anywhere">
              {paymentNotice.payment_identifier}
            </p>
          </div>
        )}

        {paymentNotice.detail && paymentNotice.detail.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Payment Details ({paymentNotice.detail.length})
            </p>
            <div className="divide-y divide-border rounded-md border">
              {paymentNotice.detail.map((detail, index) => (
                <div key={index} className="flex flex-col gap-1 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {detail.type?.coding?.[0]?.display || "Payment Detail"}
                    </span>
                    <span className="text-sm font-semibold tabular-nums">
                      {detail.amount
                        ? formatCurrency(
                            detail.amount.value,
                            detail.amount.currency
                          )
                        : "N/A"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>Ref: {detail.identifier?.value || "N/A"}</span>
                    <span>{detail.date ? formatDate(detail.date) : "N/A"}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <TaskMeta
        label="Payment Reconciliation"
        date={paymentNotice.created_date}
      />

      <div className="flex justify-end">
        <AcknowledgePaymentModal task={task} paymentNotice={paymentNotice} />
      </div>
    </div>
  );
};

const PaymentNoticeResponseCard: FC<{ task: Task }> = ({ task }) => {
  const getStatusDisplay = () => {
    if (!task.output || task.output.length === 0) return "Pending";

    const statusOutput = task.output.find(
      (output) => output.type?.coding?.[0]?.code === "status"
    );

    if (statusOutput?.valueCodeableConcept?.coding?.[0]?.display) {
      return statusOutput.valueCodeableConcept.coding[0].display;
    }

    return statusOutput?.valueCodeableConcept?.coding?.[0]?.code || "Pending";
  };

  const getStatusVariant = (status: string): BadgeVariant => {
    if (status.toLowerCase().includes("acknowledge")) return "green";
    if (status.toLowerCase().includes("complete")) return "green";
    if (status.toLowerCase().includes("pending")) return "amber";
    return "secondary";
  };

  return (
    <div className="flex flex-col gap-3">
      <TaskHeader title="Payment Notice Response">
        <Badge variant="outline">{task.intent}</Badge>
        <Badge variant={getStatusVariant(getStatusDisplay())}>
          {getStatusDisplay()}
        </Badge>
      </TaskHeader>

      <div className="rounded-md bg-muted px-3 py-2">
        <p className="text-xs text-muted-foreground">Response Status</p>
        <p className="text-sm font-medium">{getStatusDisplay()}</p>
      </div>

      {task.output && task.output.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Response Details ({task.output.length})
          </p>
          <div className="divide-y divide-border rounded-md border">
            {task.output.map((output, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-2 px-3 py-2"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  {output.type?.coding?.[0]?.code || "Output"}
                </span>
                <span className="text-sm">
                  {output.valueCodeableConcept?.coding?.[0]?.display ||
                    output.valueCodeableConcept?.coding?.[0]?.code ||
                    "N/A"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <TaskMeta label="Payment Acknowledgement" date={task.created_date} />
    </div>
  );
};

type ClaimTaskVariant = "reprocess" | "cancel";

const VARIANT_CONFIG: Record<
  ClaimTaskVariant,
  {
    requestTitle: string;
    responseTitle: string;
    icon: LucideIcon;
  }
> = {
  reprocess: {
    requestTitle: "Reprocess Request",
    responseTitle: "Reprocess Response",
    icon: RotateCcwIcon,
  },
  cancel: {
    requestTitle: "Cancellation Request",
    responseTitle: "Cancellation Response",
    icon: BanIcon,
  },
};

const DISPATCH_STATUS_META: Record<
  Task["dispatch_status"],
  { label: string; variant: BadgeVariant; icon: LucideIcon }
> = {
  pending: {
    label: "Queued",
    variant: "amber",
    icon: ClockIcon,
  },
  awaiting: {
    label: "Awaiting response",
    variant: "amber",
    icon: ClockIcon,
  },
  complete: {
    label: "Delivered",
    variant: "green",
    icon: CheckCircle2Icon,
  },
  error: {
    label: "Failed",
    variant: "destructive",
    icon: AlertTriangleIcon,
  },
};

const getReasonText = (task: Task): string | null =>
  task.reason_code?.coding?.[0]?.display ||
  task.reason_code?.text ||
  task.reason_code?.coding?.[0]?.code ||
  null;

const getTaskInput = (task: Task, code: string) =>
  task.input?.find((input) => input.type?.coding?.[0]?.code === code);

const getAuthorName = (task: Task): string | null => {
  const user = task.created_by;
  if (!user) return null;
  const name = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  return name || user.username || null;
};

const ClaimTaskHeader: FC<{
  icon: LucideIcon;
  title: string;
  subtitle: string;
  children: ReactNode;
}> = ({ icon: Icon, title, subtitle, children }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="flex min-w-0 items-start gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <h4 className="text-sm leading-tight font-semibold">{title}</h4>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>
    </div>
    {children}
  </div>
);

const ClaimTaskRequestCard: FC<{ task: Task; variant: ClaimTaskVariant }> = ({
  task,
  variant,
}) => {
  const config = VARIANT_CONFIG[variant];

  const reason = getReasonText(task);
  const amount = getTaskInput(task, "amount")?.valueMoney;
  const hasDocument = Boolean(getTaskInput(task, "document"));
  const authorName = getAuthorName(task);
  const dispatchMeta =
    DISPATCH_STATUS_META[task.dispatch_status] ?? DISPATCH_STATUS_META.pending;
  const DispatchIcon = dispatchMeta.icon;

  return (
    <div className="flex flex-col gap-3">
      <ClaimTaskHeader
        icon={config.icon}
        title={config.requestTitle}
        subtitle="Sent to payer"
      >
        <Badge variant={dispatchMeta.variant}>
          <DispatchIcon aria-hidden="true" />
          {dispatchMeta.label}
        </Badge>
      </ClaimTaskHeader>

      {reason && (
        <div className="rounded-md border bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">Reason</p>
          <p className="mt-0.5 text-sm leading-relaxed">{reason}</p>
        </div>
      )}

      {task.description && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      )}

      {(amount || hasDocument) && (
        <div className="flex flex-wrap gap-2">
          {amount && (
            <Badge variant="secondary" className="tabular-nums">
              <IndianRupeeIcon aria-hidden="true" />
              {formatCurrency(amount.value)}
            </Badge>
          )}
          {hasDocument && (
            <Badge variant="secondary">
              <FileTextIcon aria-hidden="true" />
              Document attached
            </Badge>
          )}
        </div>
      )}

      {task.dispatch_status === "error" && task.dispatch_error && (
        <Alert variant="destructive">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertDescription>{task.dispatch_error}</AlertDescription>
        </Alert>
      )}

      <TaskMeta
        label={authorName ? `Raised by ${authorName}` : "Provider request"}
        date={task.created_date}
      />
    </div>
  );
};

const ClaimTaskResponseCard: FC<{ task: Task; variant: ClaimTaskVariant }> = ({
  task,
  variant,
}) => {
  const config = VARIANT_CONFIG[variant];
  const response = task.focus as ClaimResponse | undefined;

  const code = task.code?.coding?.[0]?.code?.toLowerCase();
  const decision: "approved" | "rejected" | null =
    code === "approve" || code === "approved"
      ? "approved"
      : code === "reject" || code === "rejected" || code === "deny"
        ? "rejected"
        : null;

  const disposition = response?.disposition || task.description || null;
  const preAuthRef = response?.pre_auth_ref;
  const totals = response?.total ?? [];
  const errors = response?.error ?? [];

  const decisionMeta: {
    label: string;
    variant: BadgeVariant;
    icon: LucideIcon;
  } =
    decision === "approved"
      ? {
          label: "Approved",
          variant: "green",
          icon: CheckCircle2Icon,
        }
      : decision === "rejected"
        ? {
            label: "Rejected",
            variant: "destructive",
            icon: XCircleIcon,
          }
        : {
            label: "Response received",
            variant: "blue",
            icon: CheckCircle2Icon,
          };
  const DecisionIcon = decisionMeta.icon;

  return (
    <div className="flex flex-col gap-3">
      <ClaimTaskHeader
        icon={config.icon}
        title={config.responseTitle}
        subtitle="Payer response"
      >
        <Badge variant={decisionMeta.variant}>
          <DecisionIcon aria-hidden="true" />
          {decisionMeta.label}
        </Badge>
      </ClaimTaskHeader>

      {disposition && (
        <div className="rounded-md border bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">Payer remarks</p>
          <p className="mt-0.5 text-sm leading-relaxed">{disposition}</p>
        </div>
      )}

      {preAuthRef && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <HashIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium">Pre-auth ref:</span>
          <span className="font-mono text-foreground wrap-anywhere">
            {preAuthRef}
          </span>
        </div>
      )}

      {totals.length > 0 && (
        <div className="divide-y divide-border rounded-md border">
          {totals.map((total, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-2 px-3 py-2"
            >
              <span className="text-xs text-muted-foreground">
                {total.category?.coding?.[0]?.display ||
                  total.category?.coding?.[0]?.code ||
                  "Total"}
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {formatCurrency(total.amount?.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      {errors.length > 0 && (
        <Alert variant="destructive">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertTitle>Errors ({errors.length})</AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-1 text-xs">
              {errors.map((error, index) => (
                <li key={index}>
                  {error.code?.coding?.[0]?.display ||
                    error.code?.coding?.[0]?.code ||
                    "Unknown error"}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <TaskMeta label="Payer response" date={task.created_date} />
    </div>
  );
};

const TaskCard: FC<TaskCardProps> = ({ task }) => {
  const renderTaskContent = () => {
    switch (task.use_case) {
      case "communication_request":
        return <CommunicationRequestCard task={task} />;

      case "communication_response":
        return <CommunicationCard task={task} />;

      case "payment_notice_request":
        return <PaymentNoticeRequestCard task={task} />;

      case "payment_notice_response":
        return <PaymentNoticeResponseCard task={task} />;

      case "reprocess_request":
        return <ClaimTaskRequestCard task={task} variant="reprocess" />;

      case "reprocess_response":
        return <ClaimTaskResponseCard task={task} variant="reprocess" />;

      case "cancel_request":
        return <ClaimTaskRequestCard task={task} variant="cancel" />;

      case "cancel_response":
        return <ClaimTaskResponseCard task={task} variant="cancel" />;

      default:
        return <DefaultTaskCard task={task} />;
    }
  };

  return (
    <Card size="sm">
      <CardContent className="pt-4">{renderTaskContent()}</CardContent>
    </Card>
  );
};

export default TaskCard;
