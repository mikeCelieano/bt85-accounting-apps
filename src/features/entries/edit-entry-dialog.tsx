"use client";

import { useMemo, useRef, useState } from "react";
import { Button, FormDialog } from "@/components/ui";
import type { EntryListRow, ReferenceData } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useDropLinesConfirm } from "./drop-lines-confirm";
import { updateEntry } from "./entry-api";
import { EntryFields, focusField } from "./entry-fields";
import {
  firstInvalid,
  proposedChanges,
  settleValues,
  toPayload,
  validate,
  valuesFromEntry,
  withEntryItem,
  withoutErrors,
  type DateRules,
  type FormErrors,
  type FormValues,
} from "./form-model";
import { NEEDS_INTERNET } from "./labels";

export const NOTHING_CHANGED = "Tidak ada yang diubah. Ubah minimal satu isian.";

type Props = {
  open: boolean;
  row: EntryListRow;
  reference: ReferenceData;
  today: string;
  onClose: () => void;
  onSaved: () => void;
  onReload: () => void;
};

/** The entry form prefilled, saving over the same entry with the version that was loaded. */
export function EditEntryDialog({ open, row, reference: loaded, today, onClose, onSaved, onReload }: Props) {
  const me = useMe();
  const reference = useMemo(() => withEntryItem(loaded, row), [loaded, row]);
  // A staff member's own edit must still be dated today; managers may use any past date.
  const rules = useMemo<DateRules>(() => ({ today, min: me.role === "staff" ? today : null }), [today, me.role]);
  const [values, setValues] = useState<FormValues>(() => valuesFromEntry(row));
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const drop = useDropLinesConfirm();

  const effective = useMemo(() => settleValues(row.kind, values, reference), [row.kind, values, reference]);
  const dirty = Object.keys(proposedChanges(row.kind, row, effective)).length > 0;

  const change = (patch: Partial<FormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => withoutErrors(current, patch, values));
  };

  const submit = async () => {
    if (busy.current) return;
    const found = validate(row.kind, effective, rules, reference);
    setErrors(found);
    const invalid = firstInvalid(found);
    if (invalid) {
      focusField(rootRef.current, invalid);
      return;
    }
    if (!dirty) {
      setError({ message: NOTHING_CHANGED, conflict: false });
      return;
    }
    if (!navigator.onLine) {
      setError({ message: NEEDS_INTERNET, conflict: false });
      return;
    }
    busy.current = true;
    setSubmitting(true);
    setError(null);
    const result = await updateEntry(row.kind, toPayload(row.kind, effective, row.id), row.version);
    busy.current = false;
    setSubmitting(false);
    if (result.ok) onSaved();
    else setError({ message: result.error.message, conflict: result.error.key === "version_conflict" });
  };

  return (
    <>
      <FormDialog
        open={open}
        title="Ubah Catatan"
        onClose={onClose}
        onSubmit={submit}
        dirty={dirty}
        submitting={submitting}
        size={effective.lines.length > 0 ? "lg" : undefined}
        error={
          error && (
            <div className="flex flex-col items-start gap-2">
              <span>{error.message}</span>
              {error.conflict && (
                <Button variant="secondary" onClick={onReload}>
                  Muat ulang
                </Button>
              )}
            </div>
          )
        }
      >
        <div ref={rootRef}>
          <EntryFields
            mode="edit"
            kind={row.kind}
            accountName={row.account_name}
            values={effective}
            errors={errors}
            onChange={change}
            reference={reference}
            rules={rules}
            currentEmployee={row.employee_id && row.employee_name ? { id: row.employee_id, name: row.employee_name } : null}
            onDropLines={drop.ask}
            disabled={submitting}
          />
        </div>
      </FormDialog>
      {drop.dialog}
    </>
  );
}
