"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { keepFocusInside } from "./keep-focus-inside";
import { useModalHistory, useScrollLock } from "./modal-history";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  /** Say what will happen as a result, in plain words. */
  children: ReactNode;
  confirmLabel: string;
  dismissLabel?: string;
  variant?: "default" | "danger";
  loading?: boolean;
  loadingLabel?: string;
  onConfirm: () => void;
  onDismiss: () => void;
};

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  dismissLabel = "Tidak jadi",
  variant = "default",
  loading = false,
  loadingLabel,
  onConfirm,
  onDismiss,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dismissRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useScrollLock(open);
  useModalHistory(open, () => {
    if (loading) return false;
    onDismiss();
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // For a destructive action the safe answer gets focus first.
      (variant === "danger" ? dismissRef : confirmRef).current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, variant]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onKeyDown={keepFocusInside}
      onCancel={(event) => {
        event.preventDefault();
        if (!loading) onDismiss();
      }}
      className={cn(
        "m-auto w-[calc(100%-32px)] max-w-md overflow-y-auto overscroll-contain rounded-card bg-surface p-0 text-ink shadow-raised",
        "max-h-[calc(100dvh-32px)] backdrop:bg-ink/60",
      )}
    >
      <div className="flex flex-col gap-2 p-[16px] sm:p-[24px]">
        <h2 id={titleId} className="text-xl font-bold leading-tight text-ink">
          {title}
        </h2>
        <div id={bodyId} className="text-base text-ink">
          {children}
        </div>
        <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          <Button ref={dismissRef} variant="secondary" size="touch" disabled={loading} onClick={onDismiss}>
            {dismissLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant={variant === "danger" ? "danger" : "primary"}
            size="touch"
            loading={loading}
            loadingLabel={loadingLabel}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
