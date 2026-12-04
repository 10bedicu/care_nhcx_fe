import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "../ui/card";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronRightIcon,
  FileTextIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  InsurancePlanQuestionnaireDetail,
  InsurancePlanSupportingInfoRequirement,
  QuestionnaireAnswerOption,
  QuestionnaireItem,
  QuestionnaireItemType,
} from "@/types/insurance_plan";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FieldArrayPath,
  FieldPath,
  UseFormReturn,
  useController,
  useFieldArray,
  useWatch,
} from "react-hook-form";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { DateTimePicker } from "../ui/date-time-picker";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";

import { Textarea } from "../ui/textarea";
import { apis } from "@/apis";
import { InlineLoading } from "@/components/common/loading-spinner";
import { ClaimUseChoice } from "@/types/claim";
import { CoverageEligibilityRequest } from "@/types/coverage_eligibility";
import { EncounterDischargeDisposition } from "@/types/encounter";
import {
  buildInitialItems,
  countMissingRequiredItems,
  getForcedQuestionnaireFhirIds,
  getQuestionnaireRequirementStatus,
  hasAnswerValue,
  itemLabel,
  QuestionnaireRequirementStatus,
  CLAIM_CONSENT_OBTAINED_STORE_KEY,
  CLAIM_DISCHARGE_DISPOSITION_STORE_KEY,
  CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY,
  isQuestionnaireRequirementEffectivelyRequired,
} from "./questionnaire-helpers";
import { QuestionnaireResponseItemInput } from "./schema";
import {
  ALLOWED_UPLOAD_ACCEPT,
  ALLOWED_UPLOAD_LABEL,
  cn,
  isAllowedUploadFile,
  readInlineAttachment,
  toast,
} from "@/lib/utils";
import {
  FormCardErrorFooter,
  SectionErrorMessage,
  SectionValidationBadges,
  cardErrorBorderClass,
  sectionErrorBorderClass,
} from "@/components/common/form-card-error";
import {
  getChecklistValidationCounts,
  getSectionVirtualErrorMessage,
  hasSectionValidationIssue,
  syncVirtualFormErrorFromForm,
} from "@/lib/form-card-validation";
import { format } from "date-fns";
import { createClaimFormSchema } from "./schema";
import { useGlobalStore } from "@/hooks/use-global-store";
import { z } from "zod";

function QuantityInput({
  answerPath,
  form,
  disabled,
}: {
  answerPath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  disabled: boolean;
}) {
  const { field } = useController({
    name: `${answerPath}.value_quantity` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });
  const qty = (field.value as { value?: number; unit?: string }) ?? {};

  return (
    <div className="flex gap-2">
      <Input
        type="number"
        step="any"
        value={qty.value ?? ""}
        onChange={(e) =>
          field.onChange({
            ...qty,
            value:
              e.target.value === "" ? undefined : parseFloat(e.target.value),
          })
        }
        disabled={disabled}
        placeholder="Value"
        className="flex-1"
      />
      <Input
        value={qty.unit ?? ""}
        onChange={(e) => field.onChange({ ...qty, unit: e.target.value })}
        disabled={disabled}
        placeholder="Unit"
        className="w-28"
      />
    </div>
  );
}

function ChoiceInput({
  fhirItem,
  answerPath,
  form,
  disabled,
}: {
  fhirItem: QuestionnaireItem;
  answerPath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  disabled: boolean;
}) {
  const options: QuestionnaireAnswerOption[] = fhirItem.answerOption ?? [];

  const { field: codingField } = useController({
    name: `${answerPath}.value_coding` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });
  const { field: strField } = useController({
    name: `${answerPath}.value_string` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  const selectedCode =
    (codingField.value as { code?: string })?.code ??
    (strField.value as string) ??
    "";

  const getOptionLabel = (opt: QuestionnaireAnswerOption) =>
    opt.valueCoding?.display ??
    opt.valueCoding?.code ??
    opt.valueString ??
    String(opt.valueInteger ?? "");

  const getOptionValue = (opt: QuestionnaireAnswerOption) =>
    opt.valueCoding?.code ?? opt.valueString ?? String(opt.valueInteger ?? "");

  const handleSelect = (optValue: string) => {
    const opt = options.find((o) => getOptionValue(o) === optValue);
    if (!opt) return;
    if (opt.valueCoding) {
      codingField.onChange(opt.valueCoding);
      strField.onChange(undefined);
    } else {
      codingField.onChange(undefined);
      strField.onChange(opt.valueString ?? String(opt.valueInteger ?? ""));
    }
  };

  if (options.length <= 4) {
    return (
      <div className="flex flex-col gap-3">
        <RadioGroup
          value={selectedCode}
          onValueChange={handleSelect}
          disabled={disabled}
        >
          {options.map((opt) => {
            const val = getOptionValue(opt);
            return (
              <Label
                key={val}
                className="flex items-center gap-2 text-sm leading-snug font-normal has-data-disabled:text-muted-foreground"
              >
                <RadioGroupItem value={val} />
                {getOptionLabel(opt)}
              </Label>
            );
          })}
        </RadioGroup>
        {fhirItem.type === "open-choice" && (
          <Input
            value={
              options.some((o) => getOptionValue(o) === selectedCode)
                ? ""
                : (strField.value as string) ?? ""
            }
            onChange={(e) => {
              codingField.onChange(undefined);
              strField.onChange(e.target.value || undefined);
            }}
            disabled={disabled}
            placeholder="Or type a custom value…"
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Select
        value={selectedCode}
        onValueChange={handleSelect}
        disabled={disabled}
      >
        <SelectTrigger>
          <SelectValue placeholder="Select an option…" />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => {
            const val = getOptionValue(opt);
            return (
              <SelectItem key={val} value={val}>
                {getOptionLabel(opt)}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {fhirItem.type === "open-choice" && (
        <Input
          value={
            options.some((o) => getOptionValue(o) === selectedCode)
              ? ""
              : (strField.value as string) ?? ""
          }
          onChange={(e) => {
            codingField.onChange(undefined);
            strField.onChange(e.target.value || undefined);
          }}
          disabled={disabled}
          placeholder="Or type a custom value…"
        />
      )}
    </div>
  );
}

function AttachmentInput({
  answerPath,
  form,
  disabled,
}: {
  answerPath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  disabled: boolean;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { field } = useController({
    name: `${answerPath}.value_attachment` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedUploadFile(file)) {
      toast.error(`Unsupported file type. Allowed: ${ALLOWED_UPLOAD_LABEL}.`);
      e.target.value = "";
      return;
    }
    setIsUploading(true);
    try {
      const attachment = await readInlineAttachment(file);
      field.onChange(attachment);
    } catch {
      toast.error("Failed to read file. Please try again.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  if (field.value) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
        <FileTextIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        <Badge variant="green">
          <CheckIcon aria-hidden="true" />
          File attached
        </Badge>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          aria-label="Remove"
          onClick={() => field.onChange(undefined)}
          disabled={disabled}
        >
          <XIcon />
        </Button>
      </div>
    );
  }

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={handleFileChange}
        disabled={disabled || isUploading}
        accept={ALLOWED_UPLOAD_ACCEPT}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || isUploading}
        loading={isUploading}
        onClick={() => fileInputRef.current?.click()}
      >
        {!isUploading && <UploadIcon />}
        {isUploading ? "Reading…" : "Upload file"}
      </Button>
    </div>
  );
}

function QuestionnaireAnswerInput({
  fhirItem,
  answerPath,
  form,
  locked,
}: {
  fhirItem: QuestionnaireItem;
  answerPath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  locked?: boolean;
}) {
  const typeToValueField: Partial<Record<QuestionnaireItemType, string>> = {
    boolean: "value_boolean",
    decimal: "value_decimal",
    integer: "value_integer",
    date: "value_date",
    dateTime: "value_date_time",
    time: "value_time",
    string: "value_string",
    text: "value_string",
    url: "value_uri",
  };

  const valueField = typeToValueField[fhirItem.type];
  const { field } = useController({
    name: (valueField
      ? `${answerPath}.${valueField}`
      : `${answerPath}.__noop`) as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  // Base UI radios and checkboxes are not native controls, so the locked
  // card's disabled fieldset does not reach them.
  const disabled = !!fhirItem.readOnly || !!locked;

  if (fhirItem.type === "boolean") {
    return (
      <Label className="flex w-fit items-center gap-2 text-sm font-normal has-data-disabled:text-muted-foreground">
        <Checkbox
          checked={!!field.value}
          onCheckedChange={field.onChange}
          disabled={disabled}
        />
        {field.value ? "Yes" : "No"}
      </Label>
    );
  }

  if (fhirItem.type === "text") {
    return (
      <Textarea
        value={(field.value as string) ?? ""}
        onChange={(e) => field.onChange(e.target.value || undefined)}
        placeholder="Enter text…"
        disabled={disabled}
        rows={3}
      />
    );
  }

  if (fhirItem.type === "decimal") {
    return (
      <Input
        type="number"
        step="any"
        value={(field.value as number) ?? ""}
        onChange={(e) =>
          field.onChange(
            e.target.value === "" ? undefined : parseFloat(e.target.value),
          )
        }
        disabled={disabled}
        placeholder="0.00"
      />
    );
  }

  if (fhirItem.type === "integer") {
    return (
      <Input
        type="number"
        step="1"
        value={(field.value as number) ?? ""}
        onChange={(e) =>
          field.onChange(
            e.target.value === "" ? undefined : parseInt(e.target.value, 10),
          )
        }
        disabled={disabled}
        placeholder="0"
      />
    );
  }

  if (fhirItem.type === "date") {
    return (
      <DateTimePicker
        showTime={false}
        value={field.value ? new Date(field.value as string) : undefined}
        onChange={(value) => {
          field.onChange(value ? format(value, "yyyy-MM-dd") : undefined);
        }}
        disabled={disabled}
      />
    );
  }

  if (fhirItem.type === "dateTime") {
    return (
      <DateTimePicker
        value={field.value ? new Date(field.value as string) : undefined}
        onChange={(value) => {
          field.onChange(value ? value.toISOString() : undefined);
        }}
        disabled={disabled}
      />
    );
  }

  if (fhirItem.type === "time") {
    return (
      <Input
        type="time"
        value={(field.value as string) ?? ""}
        onChange={(e) => field.onChange(e.target.value || undefined)}
        disabled={disabled}
      />
    );
  }

  if (fhirItem.type === "url") {
    return (
      <Input
        type="url"
        value={(field.value as string) ?? ""}
        onChange={(e) => field.onChange(e.target.value || undefined)}
        disabled={disabled}
        placeholder="https://…"
      />
    );
  }

  if (fhirItem.type === "quantity") {
    return (
      <QuantityInput answerPath={answerPath} form={form} disabled={disabled} />
    );
  }

  if (fhirItem.type === "choice" || fhirItem.type === "open-choice") {
    return (
      <ChoiceInput
        fhirItem={fhirItem}
        answerPath={answerPath}
        form={form}
        disabled={disabled}
      />
    );
  }

  if (fhirItem.type === "attachment") {
    return (
      <AttachmentInput
        answerPath={answerPath}
        form={form}
        disabled={disabled}
      />
    );
  }

  return (
    <Input
      value={(field.value as string) ?? ""}
      onChange={(e) => field.onChange(e.target.value || undefined)}
      disabled={disabled}
      placeholder="Enter value…"
    />
  );
}

function RepeatingAnswerField({
  fhirItem,
  itemBasePath,
  form,
  locked,
}: {
  fhirItem: QuestionnaireItem;
  itemBasePath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  locked?: boolean;
}) {
  const { fields, append, remove } = useFieldArray({
    name: `${itemBasePath}.answer` as FieldArrayPath<
      z.infer<typeof createClaimFormSchema>
    >,
    control: form.control,
  });

  return (
    <div className="flex flex-col gap-2">
      {fields.map((f, idx) => (
        <div key={f.id} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <QuestionnaireAnswerInput
              fhirItem={fhirItem}
              answerPath={`${itemBasePath}.answer.${idx}`}
              form={form}
              locked={locked}
            />
          </div>
          {fields.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label="Remove answer"
              onClick={() => remove(idx)}
            >
              <TrashIcon className="text-destructive" />
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => append({})}
      >
        <PlusIcon />
        Add answer
      </Button>
    </div>
  );
}

function QuestionnaireItemRenderer({
  fhirItem,
  itemBasePath,
  form,
  depth,
  encounterId,
  showFieldErrors,
  locked,
}: {
  fhirItem: QuestionnaireItem;
  itemBasePath: string;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  depth: number;
  encounterId: string;
  showFieldErrors: boolean;
  locked?: boolean;
}) {
  const [groupExpanded, setGroupExpanded] = useState(true);

  const watchedAnswer = useWatch({
    control: form.control,
    name: `${itemBasePath}.answer` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
  }) as Array<Record<string, unknown>> | undefined;

  if (fhirItem.type === "display") {
    return (
      <p className="text-sm text-muted-foreground">{itemLabel(fhirItem)}</p>
    );
  }

  if (fhirItem.type === "group") {
    return (
      <Collapsible
        open={groupExpanded}
        onOpenChange={setGroupExpanded}
        className={cn(
          "flex flex-col gap-3 rounded-md border p-3",
          // Nested groups alternate surfaces so each level stays distinct.
          depth % 2 === 0 ? "bg-muted/50" : "bg-background",
        )}
      >
        <CollapsibleTrigger className="-my-1 flex w-full items-center gap-2 py-1 text-left text-sm font-semibold">
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              groupExpanded && "rotate-90",
            )}
          />
          <span className="min-w-0 wrap-anywhere">{itemLabel(fhirItem)}</span>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4">
          {fhirItem.item?.map((child, ci) => (
            <QuestionnaireItemRenderer
              key={child.linkId}
              fhirItem={child}
              itemBasePath={`${itemBasePath}.item.${ci}`}
              form={form}
              depth={depth + 1}
              encounterId={encounterId}
              showFieldErrors={showFieldErrors}
              locked={locked}
            />
          ))}
        </CollapsibleContent>
      </Collapsible>
    );
  }

  const answers = watchedAnswer ?? [];
  const hasValue = fhirItem.repeats
    ? answers.some((a) => hasAnswerValue(a))
    : hasAnswerValue(answers[0]);
  const showRequiredError =
    showFieldErrors && fhirItem.required && !hasValue;

  return (
    <FormItem>
      {/* Question texts are sentences: let them wrap as inline text. */}
      <FormLabel className="block leading-snug">
        {itemLabel(fhirItem)}
        {fhirItem.required && (
          <span aria-hidden="true" className="ml-0.5 text-destructive">
            *
          </span>
        )}
        {fhirItem.readOnly && (
          <Badge variant="secondary" size="sm" className="ml-2 align-middle">
            Read-only
          </Badge>
        )}
      </FormLabel>
      <FormControl>
        {fhirItem.repeats ? (
          <RepeatingAnswerField
            fhirItem={fhirItem}
            itemBasePath={itemBasePath}
            form={form}
            locked={locked}
          />
        ) : (
          <QuestionnaireAnswerInput
            fhirItem={fhirItem}
            answerPath={`${itemBasePath}.answer.0`}
            form={form}
            locked={locked}
          />
        )}
      </FormControl>
      {showRequiredError && (
        <p className="text-sm text-destructive">This field is required</p>
      )}
      <FormMessage />
    </FormItem>
  );
}

export function QuestionnaireResponseCard({
  detail,
  qrIdx,
  form,
  encounterId,
  onRemove,
  locked,
}: {
  detail: InsurancePlanQuestionnaireDetail;
  qrIdx: number;
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  encounterId: string;
  onRemove?: () => void;
  locked?: boolean;
}) {
  const PURPOSE_LABELS: Record<string, string> = {
    STG: "Standard Treatment Guidelines",
    PHX: "Past / Family History",
  };

  const watchedItems = useWatch({
    control: form.control,
    name: `questionnaire_responses.${qrIdx}.item` as FieldPath<
      z.infer<typeof createClaimFormSchema>
    >,
  }) as QuestionnaireResponseItemInput[] | undefined;

  const missingCount = countMissingRequiredItems(
    detail.items,
    watchedItems ?? [],
  );

  useEffect(() => {
    const nextError =
      missingCount > 0
        ? `${missingCount} required question(s) must be answered`
        : undefined;
    syncVirtualFormErrorFromForm(
      form,
      `questionnaire_responses.${qrIdx}._required_items_error`,
      nextError,
    );
  }, [form, qrIdx, missingCount]);

  const errorMessage =
    missingCount > 0
      ? `${missingCount} required question(s) must be answered`
      : undefined;
  const hasError = missingCount > 0;
  const showFieldErrors = form.formState.isSubmitted;

  return (
    <Card
      size="sm"
      className={cn(hasError && cardErrorBorderClass, locked && "opacity-90")}
    >
      <fieldset
        disabled={locked}
        className={cn(
          "m-0 min-w-0 border-0 p-0",
          locked && "pointer-events-none",
        )}
      >
        <CardHeader>
          <CardTitle className="flex min-w-0 flex-wrap items-center gap-2 self-center">
            <span className="min-w-0 wrap-anywhere">{detail.title}</span>
            {detail.purpose && (
              <Badge variant="outline">
                {PURPOSE_LABELS[detail.purpose] ?? detail.purpose}
              </Badge>
            )}
          </CardTitle>
          {(locked || onRemove) && (
            <CardAction>
              {locked ? (
                <Badge variant="secondary">
                  <LockIcon aria-hidden="true" />
                  From previous claim
                </Badge>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove questionnaire"
                  onClick={onRemove}
                >
                  <TrashIcon className="text-destructive" />
                </Button>
              )}
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {detail.items.map((fhirItem, idx) => (
            <QuestionnaireItemRenderer
              key={fhirItem.linkId}
              fhirItem={fhirItem}
              itemBasePath={`questionnaire_responses.${qrIdx}.item.${idx}`}
              form={form}
              depth={0}
              encounterId={encounterId}
              showFieldErrors={showFieldErrors}
              locked={locked}
            />
          ))}
        </CardContent>
      </fieldset>
      {hasError && errorMessage && (
        <FormCardErrorFooter message={errorMessage} />
      )}
    </Card>
  );
}

export function QuestionnaireRequirementRow({
  label,
  status,
  isRequired,
  isLoading,
  onAdd,
}: {
  label: string;
  status: QuestionnaireRequirementStatus;
  isRequired: boolean;
  isLoading?: boolean;
  onAdd?: () => void;
}) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-3 px-3 py-2 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        {status === "complete" ? (
          <CheckCircle2Icon
            aria-hidden="true"
            className="size-4 shrink-0 text-green-600"
          />
        ) : (
          <AlertCircleIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              isRequired ? "text-destructive" : "text-blue-600",
            )}
          />
        )}
        <span className="truncate">{label}</span>
      </div>
      {status === "missing" && onAdd && !isLoading && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
        >
          <PlusIcon />
          Add
        </Button>
      )}
      {status === "missing" && isLoading && (
        <InlineLoading label="Loading…" className="shrink-0" />
      )}
      {status === "incomplete" && (
        <Badge
          variant={isRequired ? "destructive" : "secondary"}
          className="shrink-0"
        >
          Complete below
        </Badge>
      )}
    </div>
  );
}

export function AddQuestionnaireSection({
  form,
  index,
  planId,
  coverageEligibilityRequest,
  claimUse,
  isResubmit,
  isItemLocked = false,
}: {
  form: UseFormReturn<z.infer<typeof createClaimFormSchema>>;
  index: number;
  planId: string | null;
  coverageEligibilityRequest?: CoverageEligibilityRequest;
  claimUse: ClaimUseChoice | undefined;
  isResubmit?: boolean;
  /** The item is read-only (approved or disabled): the toggle is disabled too. */
  isItemLocked?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const didAutoExpandRef = useRef(false);
  const { getStore } = useGlobalStore();
  const encounterId = getStore<string>("encounterId");
  const consentObtained = getStore<boolean | undefined>(
    CLAIM_CONSENT_OBTAINED_STORE_KEY,
  );
  const dischargeDisposition = getStore<
    EncounterDischargeDisposition | undefined
  >(CLAIM_DISCHARGE_DISPOSITION_STORE_KEY);
  const totalExceedsWallet = getStore<boolean | undefined>(
    CLAIM_TOTAL_EXCEEDS_WALLET_STORE_KEY,
  );
  const forcedQuestionnaireFhirIds = useMemo(
    () =>
      getForcedQuestionnaireFhirIds(
        claimUse,
        consentObtained,
        dischargeDisposition,
        totalExceedsWallet,
      ),
    [claimUse, consentObtained, dischargeDisposition, totalExceedsWallet],
  );

  const productCode = form.watch(`item.${index}.product_or_service`)?.code;

  const { data: benefitDetail, isLoading: isBenefitLoading } = useQuery({
    queryKey: ["insurancePlanBenefit", "lookup", planId, productCode],
    queryFn: () =>
      apis.insurancePlanBenefit.lookup({
        insurance_plan: planId!,
        type_code: productCode!,
      }),
    enabled: Boolean(planId && productCode),
    staleTime: 5 * 60 * 1000,
  });

  const ceQuestionnaireFhirIdsForItem = useMemo(() => {
    if (claimUse !== "preauthorization") return null;
    if (!coverageEligibilityRequest || !productCode) return null;
    const allItems =
      coverageEligibilityRequest.latest_response?.insurances?.flatMap(
        (i) => i.items ?? [],
      ) ?? [];
    const matchedItem = allItems.find((item) => item.code === productCode);
    if (!matchedItem) return new Set<string>();
    return new Set(matchedItem.required_questionnaires.map((q) => q.id));
  }, [coverageEligibilityRequest, claimUse, productCode]);

  const questionnaireRequirements = useMemo(() => {
    const all = benefitDetail?.supporting_info_requirements ?? [];
    const qReqs = all.filter((req) => req.documentation_url !== null);

    const filtered = ceQuestionnaireFhirIdsForItem
      ? qReqs.filter((req) => {
          const fhir = req.questionnaire?.fhir_id;
          if (!!fhir && forcedQuestionnaireFhirIds.has(fhir)) return true;
          return !!fhir && ceQuestionnaireFhirIdsForItem.has(fhir);
        })
      : qReqs;

    const seen = new Set<string>();
    return filtered.filter((req) => {
      const key = req.questionnaire?.fhir_id ?? req.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [
    benefitDetail,
    ceQuestionnaireFhirIdsForItem,
    forcedQuestionnaireFhirIds,
  ]);

  const isReqEffectivelyRequired = useCallback(
    (req: InsurancePlanSupportingInfoRequirement) =>
      isQuestionnaireRequirementEffectivelyRequired(
        req,
        forcedQuestionnaireFhirIds,
      ),
    [forcedQuestionnaireFhirIds],
  );

  const requiredRequirements = useMemo(
    () =>
      questionnaireRequirements.filter((req) => isReqEffectivelyRequired(req)),
    [questionnaireRequirements, isReqEffectivelyRequired],
  );

  const optionalRequirements = useMemo(
    () =>
      questionnaireRequirements.filter((req) => !isReqEffectivelyRequired(req)),
    [questionnaireRequirements, isReqEffectivelyRequired],
  );

  const questionnaireIdsToFetch = useMemo(() => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const req of questionnaireRequirements) {
      const id = req.questionnaire?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }, [questionnaireRequirements]);

  const detailQueries = useQueries({
    queries: questionnaireIdsToFetch.map((id) => ({
      queryKey: ["insurancePlanQuestionnaire", id],
      queryFn: () => apis.insurancePlanQuestionnaire.get(id),
      enabled: Boolean(id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const allDetailsLoaded = detailQueries.every((q) => !q.isLoading);
  const loadedDetails = useMemo(
    () =>
      detailQueries
        .map((q) => q.data)
        .filter(Boolean) as InsurancePlanQuestionnaireDetail[],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detailQueries.map((q) => q.dataUpdatedAt).join()],
  );

  const detailById = useMemo(() => {
    const map = new Map<string, InsurancePlanQuestionnaireDetail>();
    for (const detail of loadedDetails) {
      map.set(detail.id, detail);
    }
    return map;
  }, [loadedDetails]);

  const getDetailForReq = (req: InsurancePlanSupportingInfoRequirement) => {
    if (!req.questionnaire?.id) return undefined;
    return detailById.get(req.questionnaire.id);
  };

  const watchedQR = form.watch("questionnaire_responses") ?? [];

  const itemQRCount = useMemo(() => {
    const detailUrls = new Set(loadedDetails.map((d) => d.full_url));
    return watchedQR.filter((qr) => detailUrls.has(qr.questionnaire)).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedDetails.map((d) => d.full_url).join(), watchedQR]);

  const matchedPrefillCount = useMemo(
    () =>
      loadedDetails.filter((detail) =>
        watchedQR.some((r) => r.questionnaire === detail.full_url),
      ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadedDetails.map((d) => d.full_url).join(), watchedQR],
  );

  useEffect(() => {
    if (matchedPrefillCount > 0 && !didAutoExpandRef.current) {
      didAutoExpandRef.current = true;
      setIsExpanded(true);
    }
  }, [matchedPrefillCount]);

  type QStatus = ReturnType<typeof getQuestionnaireRequirementStatus>;

  const getQStatus = (req: InsurancePlanSupportingInfoRequirement): QStatus =>
    getQuestionnaireRequirementStatus(getDetailForReq(req), watchedQR);

  const qrValidationKey = watchedQR
    .map((qr) => {
      const detail = loadedDetails.find((d) => d.full_url === qr.questionnaire);
      if (!detail) return `${qr.questionnaire}:?`;
      return `${qr.questionnaire}:${countMissingRequiredItems(detail.items, qr.item ?? [])}`;
    })
    .join("|");

  const requiredStatuses = useMemo(
    () => requiredRequirements.map((req) => ({ req, status: getQStatus(req) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requiredRequirements, qrValidationKey, detailById],
  );

  const optionalStatuses = useMemo(
    () => optionalRequirements.map((req) => ({ req, status: getQStatus(req) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [optionalRequirements, qrValidationKey, detailById],
  );

  const questionnaireValidation = getChecklistValidationCounts([
    ...requiredStatuses.map(({ status }) => ({ status, isRequired: true })),
    ...optionalStatuses.map(({ status }) => ({ status, isRequired: false })),
  ]);

  const { field: mandatoryQRField, fieldState: mandatoryQRFieldState } =
    useController({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      name: `item.${index}._mandatory_questionnaires_error` as any,
      control: form.control,
    });

  const showValidationIssue = hasSectionValidationIssue(
    questionnaireValidation,
  );
  const isItemDisabled = form.watch(`item.${index}._is_disabled`);

  useEffect(() => {
    if (isItemDisabled) {
      syncVirtualFormErrorFromForm(
        form,
        `item.${index}._mandatory_questionnaires_error`,
        undefined,
      );
      return;
    }
    const nextError = getSectionVirtualErrorMessage(
      questionnaireValidation,
      "questionnaire",
    );
    syncVirtualFormErrorFromForm(
      form,
      `item.${index}._mandatory_questionnaires_error`,
      nextError,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form,
    index,
    questionnaireValidation.requiredMissing,
    questionnaireValidation.incomplete,
    requiredRequirements.length,
    isItemDisabled,
  ]);

  const addQuestionnaireForReq = (
    req: InsurancePlanSupportingInfoRequirement,
  ) => {
    const detail = getDetailForReq(req);
    if (!detail) return;
    const currentResponses = form.getValues("questionnaire_responses") ?? [];
    if (currentResponses.find((r) => r.questionnaire === detail.full_url))
      return;

    const currentSupportingInfo = form.getValues("supporting_info") ?? [];
    const allSeqs = [
      ...currentSupportingInfo.map((s) => s.sequence),
      ...currentResponses.map((qr) => qr.sequence),
    ];
    const newSequence = Math.max(0, ...allSeqs) + 1;

    const currentItemSeqs =
      form.getValues(`item.${index}.information_sequence`) ?? [];
    form.setValue(
      `item.${index}.information_sequence`,
      [...currentItemSeqs, newSequence],
      { shouldDirty: true },
    );

    form.setValue(
      "questionnaire_responses",
      [
        ...currentResponses,
        {
          sequence: newSequence,
          questionnaire: detail.full_url,
          category: {
            system:
              "https://nrces.in/ndhm/fhir/r4/CodeSystem/ndhm-supportinginfo-category",
            code: "STG",
            display: "Standard Treatment Guidelines",
          },
          code: {
            system:
              "https://nrces.in/ndhm/fhir/r4/ValueSet/ndhm-supportinginfo-code",
            code: "ARC",
            display:
              "Additional info related to claim (conveying additional situation and condition information.)",
          },
          item: buildInitialItems(detail.items),
        },
      ],
      { shouldDirty: true },
    );

    if (!isExpanded) setIsExpanded(true);
  };

  const removeQuestionnaireForDetail = (
    detail: InsurancePlanQuestionnaireDetail,
  ) => {
    const currentResponses = form.getValues("questionnaire_responses") ?? [];
    const qr = currentResponses.find(
      (r) => r.questionnaire === detail.full_url,
    );
    if (!qr) return;
    const removedSeq = qr.sequence;

    form.setValue(
      "questionnaire_responses",
      currentResponses.filter((r) => r.questionnaire !== detail.full_url),
      { shouldDirty: true },
    );

    const currentItemSeqs =
      form.getValues(`item.${index}.information_sequence`) ?? [];
    form.setValue(
      `item.${index}.information_sequence`,
      currentItemSeqs.filter((seq) => seq !== removedSeq),
      { shouldDirty: true },
    );
  };

  if (!productCode || !planId) return null;
  if (
    !isBenefitLoading &&
    benefitDetail &&
    questionnaireRequirements.length === 0
  )
    return null;

  const isLoading =
    isBenefitLoading ||
    (questionnaireRequirements.length > 0 && !allDetailsLoaded);

  return (
    <Collapsible
      open={isExpanded}
      onOpenChange={setIsExpanded}
      // A disabled item ignores pointer input; keep the toggle out of
      // keyboard reach too, as it was before it became a real button.
      disabled={!!isItemDisabled || isItemLocked}
      className="flex flex-col gap-3"
    >
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted",
          showValidationIssue && sectionErrorBorderClass,
        )}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              isExpanded && "rotate-90",
            )}
          />
          <span className="font-medium">Questionnaires</span>
          {!showValidationIssue && itemQRCount > 0 && (
            <Badge variant="secondary">{itemQRCount}</Badge>
          )}
          <SectionValidationBadges counts={questionnaireValidation} />
        </span>
        {isLoading && <InlineLoading label="Loading questionnaires…" />}
      </CollapsibleTrigger>

      {(mandatoryQRFieldState.error?.message || mandatoryQRField.value) && (
        <SectionErrorMessage
          message={
            mandatoryQRFieldState.error?.message ||
            (mandatoryQRField.value as string)
          }
        />
      )}

      <CollapsibleContent className="flex flex-col gap-3">
        {requiredStatuses.length > 0 && (
          <div className="flex flex-col gap-2 rounded-md border bg-muted/50 p-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Required Questionnaires
            </p>
            <div className="divide-y divide-border rounded-md border bg-background">
              {requiredStatuses.map(({ req, status }) => {
                const label =
                  req.questionnaire?.title ??
                  req.code.text ??
                  req.code.coding?.[0]?.display ??
                  req.code_code;
                const detail = getDetailForReq(req);
                return (
                  <QuestionnaireRequirementRow
                    key={req.id}
                    label={label}
                    status={status}
                    isRequired
                    isLoading={!detail && isLoading}
                    onAdd={
                      detail ? () => addQuestionnaireForReq(req) : undefined
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {optionalStatuses.length > 0 && (
          <div className="flex flex-col gap-2 rounded-md border bg-muted/50 p-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Optional Questionnaires
            </p>
            <div className="divide-y divide-border rounded-md border bg-background">
              {optionalStatuses.map(({ req, status }) => {
                const label =
                  req.questionnaire?.title ??
                  req.code.text ??
                  req.code.coding?.[0]?.display ??
                  req.code_code;
                const detail = getDetailForReq(req);
                return (
                  <QuestionnaireRequirementRow
                    key={req.id}
                    label={label}
                    status={status}
                    isRequired={false}
                    isLoading={!detail && isLoading}
                    onAdd={
                      detail ? () => addQuestionnaireForReq(req) : undefined
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {loadedDetails.map((detail) => {
          const qrIdx = watchedQR.findIndex(
            (r) => r.questionnaire === detail.full_url,
          );
          if (qrIdx === -1) return null;
          return (
            <QuestionnaireResponseCard
              key={detail.full_url}
              detail={detail}
              qrIdx={qrIdx}
              form={form}
              encounterId={encounterId}
              onRemove={() => removeQuestionnaireForDetail(detail)}
              locked={watchedQR[qrIdx]?._locked === true && !isResubmit}
            />
          );
        })}
      </CollapsibleContent>
    </Collapsible>
  );
}
