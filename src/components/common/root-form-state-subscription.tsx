import { FieldValues, UseFormReturn } from "react-hook-form";

/**
 * Subscribes the page that owns a form to its root form state. Render it
 * inside the `<form>`, next to the fields.
 *
 * The claim and coverage pages guard against submitting an unchanged prefill
 * with `isDirty`, and their item sections re-sync the form's default values
 * after every item change (`reset` with `keepDirty`). react-hook-form only
 * derives `isDirty` again after that when the root form state re-renders.
 * `ui/form` (care_fe 3.1) subscribes each field on its own, so nothing
 * subscribes the root any more; without this, adding or removing an item
 * leaves the form "unchanged" and the submit button disabled.
 *
 * It mounts with the fields (not with the page) on purpose: a subscription
 * that is already active while the prefill loads marks the form as changed.
 */
export function RootFormStateSubscription<TFieldValues extends FieldValues>({
  form,
}: {
  form: UseFormReturn<TFieldValues>;
}) {
  // Reading a key from the root proxy is what subscribes to it.
  const { errors, dirtyFields, touchedFields } = form.formState;
  void errors;
  void dirtyFields;
  void touchedFields;
  return null;
}
