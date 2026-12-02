"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { keepFocusInside } from "./keep-focus-inside";
import { useModalHistory, useScrollLock } from "./modal-history";

export type DialogSize = "md" | "lg";

export type DialogProps = {
  open: boolean;
  title: string;
  /** Called for Esc, the "Tutup" button and the device Back button. Return false when the dialog stays open. */
  onClose: () => boolean | void;
  children: ReactNode;
  footer?: ReactNode;
  size?: DialogSize;
  closeLabel?: string;
  /** Wraps the content in a form so Enter submits and footer buttons can be `type="submit"`. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
};

const SIZE: Record<DialogSize, string> = {
  md: "sm:max-w-xl",
  lg: "sm:max-w-3xl",
};

const FIELDS = "input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])";
const WRAPPER = "flex h-full max-h-[inherit] min-h-0 flex-col";
const GUTTER_X = "pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] sm:px-[24px]";

export function Dialog({ open, title, onClose, children, footer, size = "md", closeLabel = "Tutup", onSubmit }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const [scrolls, setScrolls] = useState(false);

  useScrollLock(open);
  useModalHistory(open, onClose);

  // Callers may unmount an open dialog instead of closing it, which skips the browser's own focus return.
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && !dialogRef.current?.contains(active)) openerRef.current = active;
    return () => {
      const opener = openerRef.current;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // A phone keyboard would cover the sheet at once, so touch devices start at the title.
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const first = touch ? null : bodyRef.current?.querySelector<HTMLElement>(FIELDS);
      (first ?? titleRef.current)?.focus({ preventScroll: true });
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Keyboard users need a way to scroll a body that holds no focusable control of its own.
  useEffect(() => {
    const body = bodyRef.current;
    if (!open || !body) return;
    const measure = () => setScrolls(body.scrollHeight > body.clientHeight + 1);
    const resize = new ResizeObserver(measure);
    const watch = () => {
      resize.observe(body);
      for (const child of body.children) resize.observe(child);
    };
    const mutation = new MutationObserver(() => {
      watch();
      measure();
    });
    watch();
    measure();
    mutation.observe(body, { childList: true, subtree: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
      setScrolls(false);
    };
  }, [open]);

  const content = (
    <>
      <header className={cn("flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-line pb-1 pt-[max(6px,env(safe-area-inset-top))]", GUTTER_X)}>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="min-w-0 flex-1 basis-48 py-2 text-xl leading-tight font-bold outline-none [overflow-wrap:break-word]">
          {title}
        </h2>
        <Button variant="ghost" size="sm" icon={X} onClick={() => onClose()} className="ml-auto shrink-0">
          {closeLabel}
        </Button>
      </header>
      <div
        ref={bodyRef}
        tabIndex={scrolls ? 0 : undefined}
        role={scrolls ? "region" : undefined}
        aria-labelledby={scrolls ? titleId : undefined}
        className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 focus-visible:outline-offset-[-3px] sm:py-4", GUTTER_X)}
      >
        {children}
      </div>
      {footer && (
        <footer className={cn("flex flex-col-reverse gap-2 border-t border-line pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 sm:flex-row sm:justify-end [&>*]:min-h-target [&>*]:w-full sm:[&>*]:w-auto", GUTTER_X)}>
          {footer}
        </footer>
      )}
    </>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onKeyDown={keepFocusInside}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={cn(
        "m-0 h-dvh max-h-none w-full max-w-none overflow-hidden rounded-none bg-surface p-0 text-ink shadow-raised backdrop:bg-ink/60",
        "sm:m-auto sm:h-fit sm:max-h-[90dvh] sm:rounded-card",
        SIZE[size],
      )}
    >
      {onSubmit ? (
        <form noValidate onSubmit={onSubmit} className={WRAPPER}>
          {content}
        </form>
      ) : (
        <div className={WRAPPER}>{content}</div>
      )}
    </dialog>
  );
}
