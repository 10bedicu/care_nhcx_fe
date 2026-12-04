import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface DateTimePickerProps {
  value?: Date;
  onChange: (value: Date | undefined) => void;
  disabled?: boolean;
  /** `false` hides the time field and yields the picked date as is. */
  showTime?: boolean;
  hasError?: boolean;
  className?: string;
  id?: string;
}

function formatTime(date: Date | undefined) {
  if (!date) return "";
  return `${date.getHours().toString().padStart(2, "0")}:${date
    .getMinutes()
    .toString()
    .padStart(2, "0")}`;
}

/**
 * A date picker with a time field beside it, as care_fe's
 * `Common/DateTimePicker`. Values are `Date` objects, as the claim forms hold.
 */
export function DateTimePicker({
  value,
  onChange,
  disabled,
  showTime = true,
  hasError = false,
  className,
  id,
}: DateTimePickerProps) {
  const current =
    value && !isNaN(new Date(value).getTime()) ? new Date(value) : undefined;

  const handleDateChange = (date: Date | undefined) => {
    if (!date) {
      onChange(undefined);
      return;
    }
    const next = new Date(date);
    if (showTime) {
      const time = current ?? new Date();
      next.setHours(time.getHours(), time.getMinutes(), 0, 0);
    }
    onChange(next);
  };

  const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const [hours, minutes] = event.target.value.split(":").map(Number);
    if (isNaN(hours) || isNaN(minutes)) return;
    const next = current ? new Date(current) : new Date();
    next.setHours(hours, minutes, 0, 0);
    onChange(next);
  };

  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row", className)}>
      <DatePicker
        date={current}
        onChange={handleDateChange}
        disablePicker={disabled}
        // Only grow in the row layout: as a column item `flex-1` would
        // collapse the trigger to the height of its text.
        className={cn("sm:flex-1", hasError && "border-destructive")}
      />
      {showTime && (
        <Input
          id={id}
          type="time"
          aria-invalid={hasError || undefined}
          className="sm:w-[140px]"
          value={formatTime(current)}
          onChange={handleTimeChange}
          disabled={disabled || !current}
        />
      )}
    </div>
  );
}
