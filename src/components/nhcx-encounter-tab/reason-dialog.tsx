import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FC, ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  NdhmReasonCodeOption,
  toNdhmReasonCode,
} from "@/lib/ndhm-reason-codes";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PaperclipIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Coding } from "@/types/base";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ALLOWED_UPLOAD_ACCEPT,
  ALLOWED_UPLOAD_LABEL,
  isAllowedUploadFile,
  readInlineAttachment,
  toast,
} from "@/lib/utils";
import { InlineAttachment } from "@/types/file_upload";

export interface ReasonDialogSubmitPayload {
  reason_code?: Coding;
  description?: string;
  amount?: { value: number; currency: string };
  attachment?: InlineAttachment;
}

export interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  reasonLabel?: string;
  descriptionLabel?: string;
  reasonPlaceholder?: string;
  descriptionPlaceholder?: string;
  submitLabel?: string;
  variant?: "default" | "destructive";
  loading?: boolean;
  reasonCodes: readonly NdhmReasonCodeOption[];
  onSubmit: (payload: ReasonDialogSubmitPayload) => void;
  trigger?: ReactNode;
  /** When set, shows an amount field prefilled with this value (in INR). */
  showAmount?: boolean;
  amountLabel?: string;
  defaultAmount?: number;
  /** When set, shows a file attachment picker. Requires `encounterId`. */
  showAttachment?: boolean;
  attachmentLabel?: string;
  /** Encounter id used as the associating id for the uploaded file. */
  encounterId?: string;
}

const NONE_REASON_VALUE = "__none__";

export const ReasonDialog: FC<ReasonDialogProps> = ({
  open,
  onOpenChange,
  title,
  description,
  reasonLabel = "Reason",
  descriptionLabel = "Description",
  reasonPlaceholder = "Select a reason (optional)",
  descriptionPlaceholder = "Add details for the payer (optional)…",
  submitLabel = "Submit",
  variant = "default",
  loading,
  reasonCodes,
  onSubmit,
  showAmount = false,
  amountLabel = "Amount (₹)",
  defaultAmount,
  showAttachment = false,
  attachmentLabel = "Supporting document",
}) => {
  const [selectedCode, setSelectedCode] = useState<string>(NONE_REASON_VALUE);
  const [taskDescription, setTaskDescription] = useState("");
  const [amount, setAmount] = useState<string>("");

  const [attachment, setAttachment] = useState<InlineAttachment | undefined>();
  const [attachedName, setAttachedName] = useState<string | undefined>();
  const [reading, setReading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const handleAttachmentChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedUploadFile(file)) {
      toast.error(`Unsupported file type. Allowed: ${ALLOWED_UPLOAD_LABEL}.`);
      e.target.value = "";
      return;
    }
    setReading(true);
    try {
      const inline = await readInlineAttachment(file);
      setAttachment(inline);
      setAttachedName(file.name);
    } catch {
      toast.error("Failed to read file. Please try again.");
    } finally {
      setReading(false);
      e.target.value = "";
    }
  };

  useEffect(() => {
    if (!open) {
      setSelectedCode(NONE_REASON_VALUE);
      setTaskDescription("");
      setAmount("");
      setAttachment(undefined);
      setAttachedName(undefined);
    } else if (showAmount && defaultAmount !== undefined) {
      setAmount(defaultAmount > 0 ? String(defaultAmount) : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const payload: ReasonDialogSubmitPayload = {};
    if (selectedCode !== NONE_REASON_VALUE) {
      const option = reasonCodes.find((c) => c.code === selectedCode);
      if (option) {
        payload.reason_code = toNdhmReasonCode(option);
      }
    }
    const trimmedDescription = taskDescription.trim();
    if (trimmedDescription) {
      payload.description = trimmedDescription;
    }
    if (showAmount) {
      const value = Number(amount);
      if (Number.isFinite(value) && value > 0) {
        payload.amount = { value, currency: "INR" };
      }
    }
    if (showAttachment && attachment) {
      payload.attachment = attachment;
    }
    onSubmit(payload);
  };

  const busy = loading || reading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-reason-code`}>{reasonLabel}</Label>
            <Select value={selectedCode} onValueChange={setSelectedCode}>
              <SelectTrigger id={`${id}-reason-code`} className="w-full">
                <SelectValue placeholder={reasonPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_REASON_VALUE}>
                  No specific reason
                </SelectItem>
                {reasonCodes.map((option) => (
                  <SelectItem key={option.code} value={option.code}>
                    {option.display}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {showAmount && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-amount`}>{amountLabel}</Label>
              <Input
                id={`${id}-amount`}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                aria-describedby={`${id}-amount-hint`}
              />
              <p
                id={`${id}-amount-hint`}
                className="text-xs text-muted-foreground"
              >
                Prefilled with the shortfall (requested − approved). Edit if
                needed.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-description`}>{descriptionLabel}</Label>
            <Textarea
              id={`${id}-description`}
              value={taskDescription}
              onChange={(e) => setTaskDescription(e.target.value)}
              placeholder={descriptionPlaceholder}
              rows={4}
            />
          </div>

          {showAttachment && (
            <div className="flex flex-col gap-2">
              <Label>{attachmentLabel}</Label>
              {attachedName ? (
                <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/50 py-1 pr-1 pl-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <PaperclipIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate">{attachedName}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove attachment"
                    onClick={() => {
                      setAttachment(undefined);
                      setAttachedName(undefined);
                    }}
                    disabled={busy}
                  >
                    <XIcon />
                  </Button>
                </div>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={handleAttachmentChange}
                    disabled={busy}
                    accept={ALLOWED_UPLOAD_ACCEPT}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                  >
                    <PaperclipIcon />
                    {reading ? "Reading…" : "Attach file"}
                  </Button>
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Close
            </Button>
            <Button
              type="submit"
              variant={variant === "destructive" ? "destructive" : "default"}
              loading={busy}
              disabled={busy}
            >
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ReasonDialog;
