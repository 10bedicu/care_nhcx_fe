import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { FC, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "../ui/button";
import { AlertTriangleIcon, CheckCircleIcon } from "lucide-react";
import { Label } from "../ui/label";
import { PaymentNotice } from "@/types/payment";
import { Task } from "@/types/task";
import { apis } from "@/apis";
import { toast } from "@/lib/utils";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

const acknowledgePaymentFormSchema = z.object({
  acknowledged_amount: z.number().min(0.01, "Amount must be greater than 0"),
});

interface AcknowledgePaymentModalProps {
  task: Task;
  paymentNotice: PaymentNotice;
}

const AcknowledgePaymentModal: FC<AcknowledgePaymentModalProps> = ({
  task,
  paymentNotice,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const queryClient = useQueryClient();

  const form = useForm<z.infer<typeof acknowledgePaymentFormSchema>>({
    resolver: zodResolver(acknowledgePaymentFormSchema),
    defaultValues: {
      acknowledged_amount: undefined,
    },
  });

  const { mutate: acknowledgePayment, isPending } = useMutation({
    mutationFn: apis.payment.acknowledge,
    onSuccess: () => {
      form.reset();
      toast.success("Payment acknowledged successfully");
      setIsOpen(false);
      queryClient.invalidateQueries({
        queryKey: ["tasks", task.claim],
      });
    },
    onError: (error) => {
      console.error("Error acknowledging payment:", error);
      toast.error("Failed to acknowledge payment");
    },
  });

  const onSubmit = async () => {
    try {
      acknowledgePayment(paymentNotice.id);
    } catch (error) {
      console.error("Error in onSubmit:", error);
    }
  };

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

  const expectedAmount = paymentNotice.payment_amount?.value || 0;
  const acknowledgedAmount = form.watch("acknowledged_amount");
  const isAmountMatching = Math.abs(expectedAmount - acknowledgedAmount) < 0.01;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <CheckCircleIcon aria-hidden="true" />
          Acknowledge Payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Acknowledge Payment</DialogTitle>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/50 p-4">
            <h3 className="text-sm font-semibold">Payment Summary</h3>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">
                Expected Amount:
              </span>
              <span className="text-base font-semibold tabular-nums">
                {formatCurrency(
                  expectedAmount,
                  paymentNotice.payment_amount?.currency,
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">
                Payment Date:
              </span>
              <span className="text-sm font-medium">
                {paymentNotice.payment_date
                  ? new Date(paymentNotice.payment_date).toLocaleDateString()
                  : "N/A"}
              </span>
            </div>
            {paymentNotice.payment_identifier && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">
                  Payment ID:
                </span>
                <span className="font-mono text-sm font-medium wrap-anywhere">
                  {paymentNotice.payment_identifier}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="acknowledged_amount">Amount Received</Label>
            <InputGroup>
              <InputGroupInput
                id="acknowledged_amount"
                placeholder="Enter the amount you received"
                aria-invalid={!!form.formState.errors.acknowledged_amount}
                onKeyPress={(e) => {
                  const allowedKeys = [
                    "0",
                    "1",
                    "2",
                    "3",
                    "4",
                    "5",
                    "6",
                    "7",
                    "8",
                    "9",
                    ".",
                    "Backspace",
                    "Delete",
                    "Tab",
                    "Enter",
                    "ArrowLeft",
                    "ArrowRight",
                    "ArrowUp",
                    "ArrowDown",
                  ];
                  if (!allowedKeys.includes(e.key)) {
                    e.preventDefault();
                  }
                  if (
                    e.key === "." &&
                    (e.target as HTMLInputElement).value.includes(".")
                  ) {
                    e.preventDefault();
                  }
                }}
                {...form.register("acknowledged_amount", {
                  valueAsNumber: true,
                })}
              />
              <InputGroupAddon align="inline-end">
                {paymentNotice.payment_amount?.currency || "INR"}
              </InputGroupAddon>
            </InputGroup>
            {form.formState.errors.acknowledged_amount && (
              <p className="text-sm text-destructive">
                {form.formState.errors.acknowledged_amount.message}
              </p>
            )}
          </div>

          <Alert variant={isAmountMatching ? "success" : "warning"}>
            {isAmountMatching ? (
              <CheckCircleIcon aria-hidden="true" />
            ) : (
              <AlertTriangleIcon aria-hidden="true" />
            )}
            <AlertTitle>
              {isAmountMatching
                ? "Amount matches expected payment"
                : "Amount differs from expected payment"}
            </AlertTitle>
            {!isAmountMatching && (
              <AlertDescription>
                Please verify the amount received matches the expected payment
              </AlertDescription>
            )}
          </Alert>

          <DialogFooter>
            <Button type="submit" disabled={isPending || !isAmountMatching}>
              <CheckCircleIcon aria-hidden="true" />
              <span>
                {isPending ? "Acknowledging..." : "Acknowledge Payment"}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AcknowledgePaymentModal;
