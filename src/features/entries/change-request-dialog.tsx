"use client";

import { useMemo, useRef, useState } from "react";
import { FormDialog, SegmentedControl, TextArea } from "@/components/ui";
import { newId, submitChangeRequest, type EntryListRow, type ReferenceData, type RequestType } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useDropLinesConfirm } from "./drop-lines-confirm";
import { NOTHING_CHANGED } from "./edit-entry-dialog";
import { EntryFields, focusField } from "./entry-fields";
import {
  firstInvalid,
  proposedChanges,
  REASON_MAX,
  settleValues,
  validate,
  valuesFromEntry,
  withEntryItem,
  withoutErrors,
  type DateRules,
  type FormErrors,
  type FormValues,
} from "./form-model";
import { NEEDS_INTERNET } from "./labels";

type Props = {
  open: boolean;
  row: EntryListRow;
  reference: ReferenceData;
  today: string;
  onClose: () => void;
  onSent: () => void;
};

type Kind = Exclude<RequestType, "create">;

/** A staff member asks a manager to fix or cancel an entry that is no longer theirs to change directly. */
export function ChangeRequestDialog({ open, row, reference: loaded, today, onClose, onSent }: Props) {
  const me = useMe();
  const reference = useMemo(() => withEntryItem(loaded, row), [loaded, row]);
  const rules = useMemo<DateRules>(() => ({ today, min: me.window_start }), [today, me.window_start]);
  const [type, setType] = useState<Kind>("edit");
  const [values, setValues] = useState<FormValues>(() => valuesFromEntry(row));
  const [errors, setErrors] = useState<FormErrors>({});
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [requestId] = useState(() => newId());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const drop = useDropLinesConfirm();

  const effective = useMemo(() => settleValues(row.kind, values, reference), [row.kind, values, reference]);
  const edited = Object.keys(proposedChanges(row.kind, row, effective)).length > 0;
  const dirty = reason !== "" || type !== "edit" || edited;

  const change = (patch: Partial<FormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => withoutErrors(current, patch, values));
  };

  const submit = async () => {
    if (busy.current) return;
    if (type === "edit") {
      const found = validate(row.kind, effective, rules, reference);
      setErrors(found);
      const invalid = firstInvalid(found);
      if (invalid) {
        focusField(rootRef.current, invalid);
        return;
      }
      if (!edited) {
        setError(NOTHING_CHANGED);
        return;
      }
    }
    if (reason.trim() === "") {
      setReasonError("Isi alasan permintaan.");
      focusField(rootRef.current, "reason");
      return;
    }
    if (!navigator.onLine) {
      setError(NEEDS_INTERNET);
      return;
    }

    busy.current = true;
    setSubmitting(true);
    setError(null);
    const result = await submitChangeRequest({
      id: requestId,
      entry_kind: row.kind,
      entry_id: row.id,
      request_type: type,
      proposed_changes: type === "edit" ? proposedChanges(row.kind, row, effective) : null,
      reason: reason.trim(),
    });
    busy.current = false;
    setSubmitting(false);
    if (result.ok) onSent();
    else setError(result.error.message);
  };

  return (
    <>
      <FormDialog
        open={open}
        title="Ajukan Perubahan"
        onClose={onClose}
        onSubmit={submit}
        dirty={dirty}
        submitLabel="Kirim permintaan"
        submittingLabel="Mengirim…"
        submitting={submitting}
        size={type === "edit" && effective.lines.length > 0 ? "lg" : undefined}
        error={error}
      >
        <div ref={rootRef} className="flex flex-col gap-4">
          <SegmentedControl
            legend="Jenis permintaan"
            showLegend
            value={type}
            options={[
              { value: "edit", label: "Ubah data" },
              { value: "void", label: "Hapus catatan" },
            ]}
            onChange={(next) => {
              setType(next);
              setError(null);
            }}
          />

          {type === "edit" && (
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
          )}

          <div data-field="reason">
            <TextArea
              label="Alasan (wajib)"
              maxLength={REASON_MAX}
              value={reason}
              error={reasonError}
              disabled={submitting}
              onChange={(event) => {
                setReason(event.currentTarget.value);
                setReasonError(null);
              }}
            />
          </div>
        </div>
      </FormDialog>
      {drop.dialog}
    </>
  );
}
