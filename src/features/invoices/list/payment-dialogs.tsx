"use client";

import { useState } from "react";
import { Banner, ConfirmDialog, DateField, FormDialog } from "@/components/ui";
import {
  markInvoicePaid,
  messageFor,
  unmarkInvoicePaid,
  type ApiError,
  type Invoice,
  type InvoiceListRow,
} from "@/lib/api";
import { isIsoDate } from "@/lib/format";

const STALE_KEYS = ["version_conflict", "already_voided", "invoice_paid", "not_editable"];

type DialogProps = {
  /** The invoice to change; null keeps the dialog closed. Give the component a `key` per invoice so the form starts fresh. */
  invoice: InvoiceListRow | null;
  onClose: () => void;
  onDone: (invoice: Invoice) => void;
  /** Called when the server says the invoice changed meanwhile, so the list can reload. */
  onConflict: () => void;
};

export function MarkPaidDialog({ invoice, today, onClose, onDone, onConflict }: DialogProps & { today: string }) {
  const [paidOn, setPaidOn] = useState(today);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!invoice || saving) return;
    if (!isIsoDate(paidOn)) {
      setFieldError("Isi tanggal lunas.");
      return;
    }
    if (paidOn < invoice.invoice_date || paidOn > today) {
      setFieldError(messageFor("invalid_paid_date"));
      return;
    }
    setFieldError(null);
    setFailure(null);
    setSaving(true);
    const result = await markInvoicePaid({ id: invoice.id, expected_version: invoice.version, paid_on: paidOn });
    setSaving(false);
    if (result.ok) {
      onDone(result.data);
      return;
    }
    setFailure(result.error);
    if (STALE_KEYS.includes(result.error.key)) onConflict();
  }

  return (
    <FormDialog
      open={invoice !== null}
      title="Tandai lunas"
      submitLabel="Tandai lunas"
      submittingLabel="Menyimpan…"
      submitting={saving}
      error={failure?.message}
      onClose={onClose}
      onSubmit={submit}
    >
      {invoice && (
        <p className="text-base text-ink">
          Invoice <span className="font-bold [overflow-wrap:anywhere]">{invoice.number}</span> akan ditandai lunas. Ini hanya menandai invoice; pemasukan di kas tetap dicatat terpisah.
        </p>
      )}
      <DateField
        label="Tanggal lunas"
        value={paidOn}
        onChange={setPaidOn}
        today={today}
        min={invoice?.invoice_date}
        minReason="Tanggal lunas tidak boleh sebelum tanggal invoice"
        max={today}
        error={fieldError}
      />
    </FormDialog>
  );
}

export function UnmarkPaidDialog({ invoice, onClose, onDone, onConflict }: DialogProps) {
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!invoice || saving) return;
    setFailure(null);
    setSaving(true);
    const result = await unmarkInvoicePaid({ id: invoice.id, expected_version: invoice.version });
    setSaving(false);
    if (result.ok) {
      onDone(result.data);
      return;
    }
    setFailure(result.error);
    if (STALE_KEYS.includes(result.error.key)) onConflict();
  }

  return (
    <ConfirmDialog
      open={invoice !== null}
      title="Batalkan tanda lunas?"
      confirmLabel="Ya, batalkan tanda lunas"
      loading={saving}
      loadingLabel="Menyimpan…"
      onDismiss={onClose}
      onConfirm={() => void confirm()}
    >
      <div className="flex flex-col gap-3">
        <p>
          Invoice {invoice?.number} kembali jadi Belum lunas (atau Overdue kalau sudah lewat jatuh tempo).
        </p>
        {failure && <Banner tone="danger">{failure.message}</Banner>}
      </div>
    </ConfirmDialog>
  );
}
