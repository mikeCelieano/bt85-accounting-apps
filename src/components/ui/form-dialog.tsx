"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useDirtyForm } from "@/features/pwa/dirty-forms";
import { Banner } from "./banner";
import { Button, type ButtonVariant } from "./button";
import { ConfirmDialog } from "./confirm-dialog";
import { Dialog, type DialogSize } from "./dialog";

export type FormDialogProps = {
  open: boolean;
  title: string;
  /** Called when the dialog should disappear: after "Tutup" is confirmed, or straight away when nothing was typed. */
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  /** True once the person has typed or changed something that is not saved yet. */
  dirty?: boolean;
  submitLabel?: string;
  /** Keep this off unless the screen also says what is missing; a dead button alone confuses people. */
  submitDisabled?: boolean;
  submitVariant?: Extract<ButtonVariant, "primary" | "danger" | "inflow" | "outflow" | "transfer">;
  submitting?: boolean;
  submittingLabel?: string;
  cancelLabel?: string;
  error?: ReactNode;
  footerExtra?: ReactNode;
  size?: DialogSize;
  children: ReactNode;
};

export function FormDialog({
  open,
  title,
  onClose,
  onSubmit,
  dirty = false,
  submitLabel = "Simpan",
  submitDisabled = false,
  submitVariant = "primary",
  submitting = false,
  submittingLabel = "Menyimpan…",
  cancelLabel = "Batal",
  error,
  footerExtra,
  size,
  children,
}: FormDialogProps) {
  const [asking, setAsking] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setAsking(false);
  }

  useDirtyForm(open && dirty);

  const requestClose = (): boolean => {
    if (submitting) return false;
    if (dirty) {
      setAsking(true);
      return false;
    }
    onClose();
    return true;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    void onSubmit(event);
  };

  return (
    <>
      <Dialog
        open={open}
        title={title}
        size={size}
        onClose={requestClose}
        onSubmit={handleSubmit}
        footer={
          <>
            {footerExtra}
            <Button variant="secondary" size="touch" disabled={submitting} onClick={requestClose}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant={submitVariant} size="touch" disabled={submitDisabled} loading={submitting} loadingLabel={submittingLabel}>
              {submitLabel}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {error && <Banner tone="danger">{error}</Banner>}
          {children}
        </div>
      </Dialog>
      <ConfirmDialog
        open={open && asking}
        variant="danger"
        title="Tutup formulir?"
        confirmLabel="Tutup"
        dismissLabel="Kembali ke formulir"
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
        onDismiss={() => setAsking(false)}
      >
        Isian yang belum disimpan akan hilang.
      </ConfirmDialog>
    </>
  );
}
