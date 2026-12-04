import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FC, useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { LamaDamaTreatmentTiming } from "./lama-dama-helpers";

export interface LamaDamaTreatmentDialogProps {
  open: boolean;
  dispositionLabel: string;
  isDeath?: boolean;
  onConfirm: (timing: LamaDamaTreatmentTiming) => void;
}

const NONE_VALUE = "__none__";

export const LamaDamaTreatmentDialog: FC<LamaDamaTreatmentDialogProps> = ({
  open,
  dispositionLabel,
  isDeath = false,
  onConfirm,
}) => {
  const [selectedTiming, setSelectedTiming] = useState<string>(NONE_VALUE);

  useEffect(() => {
    if (!open) {
      setSelectedTiming(NONE_VALUE);
    }
  }, [open]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedTiming === "before_during" || selectedTiming === "after") {
      onConfirm(selectedTiming);
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Treatment timing for {dispositionLabel}</DialogTitle>
          <DialogDescription>
            {isDeath
              ? "Please specify when the patient died. This determines whether the claim should include only the LM100 benefit or the full treatment details."
              : "Please specify when the patient left against medical advice. This determines whether the claim should include only the LM100 benefit or the full treatment details."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-2">
            <Label htmlFor="lama-dama-timing">
              {isDeath
                ? "When did the patient die?"
                : "When did the patient leave?"}
              <span className="-ml-1 text-destructive">*</span>
            </Label>
            {/* An empty value makes the trigger show its placeholder. */}
            <Select
              value={selectedTiming === NONE_VALUE ? "" : selectedTiming}
              onValueChange={setSelectedTiming}
            >
              <SelectTrigger id="lama-dama-timing">
                <SelectValue placeholder="Select treatment timing" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="before_during">
                  Before or during treatment
                </SelectItem>
                <SelectItem value="after">After treatment</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={selectedTiming === NONE_VALUE}>
              Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
