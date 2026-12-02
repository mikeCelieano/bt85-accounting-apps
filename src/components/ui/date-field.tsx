"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FocusEvent, type ReactNode } from "react";
import {
  correctDate,
  dateFixMessage,
  dateRangeError,
  dateToTyped,
  formatDateIncomplete,
  formatDateLongSafe,
  isIsoDate,
  maskTypedDate,
  partsFromDigits,
  partsFromISO,
  todayWIB,
} from "@/lib/format";
import { Button } from "./button";
import { CalendarPopover } from "./calendar-popover";
import { cn } from "./cn";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

export type DateFieldProps = {
  label: string;
  /** `YYYY-MM-DD`, or an empty string when nothing is chosen yet. */
  value: string;
  /** Only ever called with a real date inside min and max; a slip is corrected and explained under the field. */
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  /** Why `min` is the earliest date, shown when a typed date is moved up to it, e.g. "Staf hanya bisa mengisi 7 hari terakhir". */
  minReason?: string;
  /** The server's idea of today when known; falls back to the device clock in WIB. */
  today?: string;
  defaultToday?: boolean;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  id?: string;
  name?: string;
  disabled?: boolean;
  /** For screens that place two dates side by side: below 640px the input may shrink, "Hari ini" is left out and the day line is shortened. */
  compact?: boolean;
  /** Leaves out the "Dipilih: ..." day line below 640px; the date field and "Hari ini" stay. */
  hideLongDateOnPhone?: boolean;
};

function subscribePointer(listener: () => void): () => void {
  const query = window.matchMedia("(pointer: fine)");
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** A mouse or trackpad types the date; a phone keeps the system picker. */
function useFinePointer(): boolean {
  return useSyncExternalStore(
    subscribePointer,
    () => window.matchMedia("(pointer: fine)").matches,
    () => false,
  );
}

const ISO_PASTE = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/;

export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  minReason,
  today,
  defaultToday = true,
  hint,
  error,
  optional,
  id,
  name,
  disabled,
  compact = false,
  hideLongDateOnPhone = false,
}: DateFieldProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  const noteId = `${ids.control}-note`;
  const todayIso = today ?? todayWIB();
  const todayAllowed = (!min || todayIso >= min) && (!max || todayIso <= max);
  const valid = isIsoDate(value);
  const rangeError = dateRangeError(value, min, max) ?? error;
  const typing = useFinePointer();

  const [note, setNote] = useState<{ message: string; value: string } | null>(null);
  const [text, setText] = useState(() => dateToTyped(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(dateToTyped(value));
  }

  const lastValid = useRef<string | null>(valid ? value : null);
  useEffect(() => {
    lastValid.current = valid ? value : null;
  }, [valid, value]);

  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !defaultToday) return;
    filled.current = true;
    if (!valid && !disabled && todayAllowed) onChange(todayIso);
  }, [defaultToday, disabled, onChange, todayAllowed, todayIso, valid]);

  const [open, setOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const textBox = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Every way of entering a date ends here, so the value that leaves the field is always real and inside the limits.
  const settle = (parts: { day: number; month: number; year: number }) => {
    const { value: next, fix } = correctDate(parts, { min, max });
    setNote(fix ? { message: dateFixMessage(fix, next, { min, max, today: todayIso, minReason }), value: next } : null);
    setText(dateToTyped(next));
    if (next !== value) onChange(next);
  };

  const restore = () => {
    const last = lastValid.current;
    setText(dateToTyped(last ?? ""));
    setNote(last ? { message: formatDateIncomplete(last), value: last } : null);
  };

  const openCalendar = (intoGrid: boolean) => {
    if (disabled) return;
    setFocusRequest((count) => (intoGrid ? count + 1 : 0));
    setOpen(true);
  };

  const closeCalendar = (returnFocus: boolean) => {
    setOpen(false);
    setFocusRequest(0);
    if (returnFocus) textBox.current?.focus();
  };

  const typed = (raw: string) => {
    setNote(null);
    const pasted = ISO_PASTE.exec(raw);
    const parts = pasted ? { year: Number(pasted[1]), month: Number(pasted[2]), day: Number(pasted[3]) } : partsFromDigits(raw.replace(/\D/g, "").slice(0, 8));
    if (parts) settle(parts);
    else setText(maskTypedDate(raw));
  };

  const leftTyping = (event: FocusEvent<HTMLInputElement>) => {
    if (!panel.current?.contains(event.relatedTarget)) setOpen(false);
    if (partsFromDigits(text.replace(/\D/g, ""))) return;
    if (text === "" && !lastValid.current) return;
    restore();
  };

  const chosen = (raw: string) => {
    const parts = partsFromISO(raw);
    if (parts) settle(parts);
    else if (lastValid.current) restore();
  };

  const keepDate = (event: FocusEvent<HTMLInputElement>) => {
    if (!isIsoDate(event.currentTarget.value) && lastValid.current) {
      event.currentTarget.value = lastValid.current;
      restore();
    }
  };

  // The message belongs to the date it produced; once the date changes some other way it is no longer true.
  const shownNote = note && note.value === value ? note.message : null;
  const describedIds = describedBy(ids, { hint: Boolean(hint), error: Boolean(rangeError) }, shownNote ? noteId : undefined);
  const inputSize = cn(controlClasses, "text-left");

  return (
    <Field ids={ids} label={label} hint={hint} error={rangeError} optional={optional}>
      <div className="flex flex-wrap items-start gap-2">
        <div ref={box} className={cn("relative flex-1", compact ? "min-w-0 sm:min-w-[9.5rem]" : "min-w-[11rem]")}>
          {typing ? (
            <>
              <input
                ref={textBox}
                id={ids.control}
                name={name}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="dd/mm/yyyy"
                maxLength={10}
                required
                disabled={disabled}
                value={text}
                onChange={(event) => typed(event.currentTarget.value)}
                onClick={() => !open && openCalendar(false)}
                onBlur={leftTyping}
                onKeyDown={(event) => {
                  if (event.altKey && event.key === "ArrowDown") {
                    event.preventDefault();
                    openCalendar(true);
                  } else if (event.key === "Escape" && open) {
                    event.preventDefault();
                    event.stopPropagation();
                    closeCalendar(false);
                  }
                }}
                aria-haspopup="dialog"
                aria-invalid={rangeError ? true : undefined}
                aria-describedby={describedIds}
                className={cn(inputSize, "pr-12 tabular-nums")}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="Buka kalender"
                disabled={disabled}
                onClick={() => (open && focusRequest > 0 ? closeCalendar(true) : openCalendar(true))}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-ink-soft transition-colors duration-150 hover:bg-sunken disabled:text-placeholder"
              >
                <CalendarDays aria-hidden className="size-5" />
              </button>
              {open && (
                <CalendarPopover
                  anchorRef={box}
                  panelRef={panel}
                  value={value}
                  min={min}
                  max={max}
                  today={todayIso}
                  focusRequest={focusRequest}
                  onPick={(iso) => {
                    const parts = partsFromISO(iso);
                    if (parts) settle(parts);
                    closeCalendar(true);
                  }}
                  onClose={(reason) => closeCalendar(reason === "escape")}
                />
              )}
            </>
          ) : (
            <input
              id={ids.control}
              name={name}
              type="date"
              value={value}
              min={min}
              max={max}
              required
              disabled={disabled}
              onChange={(event) => chosen(event.currentTarget.value)}
              onBlur={keepDate}
              aria-invalid={rangeError ? true : undefined}
              aria-describedby={describedIds}
              className={cn(inputSize, "w-full min-w-0")}
            />
          )}
        </div>
        <span className={compact ? "hidden sm:inline-flex" : "contents"}>
          <Button
            variant="secondary"
            size="touch"
            disabled={disabled || !todayAllowed}
            onClick={() => {
              setNote(null);
              onChange(todayIso);
            }}
          >
            Hari ini
          </Button>
        </span>
      </div>
      {shownNote && (
        <p id={noteId} role="status" aria-live="polite" className="text-base font-semibold text-bahaya">
          {shownNote}
        </p>
      )}
      {valid && compact && !hideLongDateOnPhone && <p className="text-base text-ink-soft sm:hidden">{formatDateLongSafe(value)}</p>}
      {valid && (
        <p className={cn("text-base text-ink-soft", (compact || hideLongDateOnPhone) && "hidden sm:block")}>
          Dipilih: <span className="font-bold text-ink">{formatDateLongSafe(value)}</span>
        </p>
      )}
    </Field>
  );
}
