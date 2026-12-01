"use client";

import { useState } from "react";
import { Banner, ConfirmDialog, TextField } from "@/components/ui";
import { voidInvoice, type ApiError, type Invoice, type InvoiceListRow } from "@/lib/api";

const REASON_MAX = 500;

export type VoidInvoiceDialogProps = {
  /** The invoice to cancel; null keeps the dialog closed. Give the component a `key` per invoice so the form starts empty. */
  invoice: InvoiceListRow | null;
  onClose: () => void;
  onVoided: (invoice: Invoice) => void;
  /** Called when the server says the invoice changed meanwhile, so the list can reload. */
  onConflict: () => void;
};

export function VoidInvoiceDialog({ invoice, onClose, onVoided, onConflict }: VoidInvoiceDialogProps) {
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!invoice || saving) return;
    const text = reason.trim();
    if (!text) {
      setFieldError("Isi alasan pembatalan.");
      document.getElementById("void-reason")?.focus();
      return;
    }
    setFieldError(null);
    setFailure(null);
    setSaving(true);
    const result = await voidInvoice({ id: invoice.id, expected_version: invoice.version, reason: text });
    setSaving(false);
    if (result.ok) {
      onVoided(result.data);
      return;
    }
    setFailure(result.error);
    if (["version_conflict", "already_voided", "invoice_paid"].includes(result.error.key)) onConflict();
  }

  return (
    <ConfirmDialog
      open={invoice !== null}
      title={invoice ? `Batalkan invoice ${invoice.number}?` : "Batalkan invoice?"}
      confirmLabel="Ya, batalkan invoice"
      loading={saving}
      variant="danger"
      onDismiss={onClose}
      onConfirm={() => void confirm()}
    >
      <div className="flex flex-col gap-3">
        <p>Nomor invoice tetap tercatat dan PDF akan diberi tanda DIBATALKAN. Ini tidak bisa diurungkan.</p>
        <TextField
          id="void-reason"
          label="Alasan pembatalan"
          autoCapitalize="sentences"
          value={reason}
          maxLength={REASON_MAX}
          autoComplete="off"
          error={fieldError}
          onChange={(event) => setReason(event.currentTarget.value)}
        />
        {failure && <Banner tone="danger">{failure.message}</Banner>}
      </div>
    </ConfirmDialog>
  );
}
