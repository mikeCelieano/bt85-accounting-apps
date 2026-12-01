"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { MAX_AMOUNT, MAX_AMOUNT_DIGITS, formatIDR, formatIDRInput, parseIDRInput, terbilang } from "@/lib/format";
import { cn } from "./cn";
import { Field, describedBy, fieldIds } from "./field";

export type MoneyInputProps = {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  id?: string;
  name?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onBlur?: () => void;
  /** Turn off the line under the field (the amount in words, or the typing hint) when the screen explains it once elsewhere. */
  showWords?: boolean;
};

function caretAfterDigits(text: string, digitCount: number): number {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i++) {
    if (/\d/.test(text[i])) seen += 1;
    if (seen === digitCount) return i + 1;
  }
  return text.length;
}

export function MoneyInput({
  label,
  value,
  onChange,
  hint,
  error,
  optional,
  id,
  name,
  disabled,
  autoFocus,
  onBlur,
  showWords = true,
}: MoneyInputProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  const wordsId = `${ids.control}-words`;
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingDigits = useRef<number | null>(null);
  const [tooLong, setTooLong] = useState(false);
  const text = value === null ? "" : formatIDRInput(value);
  const words = value !== null && value > 0 ? terbilang(value) : null;

  // Re-grouping the digits moves the caret to the end; put it back after the same digit.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (pendingDigits.current !== null && input && document.activeElement === input) {
      const position = caretAfterDigits(text, pendingDigits.current);
      input.setSelectionRange(position, position);
    }
    pendingDigits.current = null;
  });

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.currentTarget.value;
    const caret = event.currentTarget.selectionStart ?? raw.length;
    // A paste may carry the app's own ".00" suffix, which typing never produces.
    const pasted = (event.nativeEvent as InputEvent).inputType === "insertFromPaste";
    if (pasted) {
      const parsed = parseIDRInput(raw);
      if (parsed === null && /\d/.test(raw)) {
        setTooLong(true);
        return;
      }
      setTooLong(false);
      pendingDigits.current = parsed === null ? 0 : String(parsed).length;
      onChange(parsed);
      return;
    }
    const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    if (digits.length > MAX_AMOUNT_DIGITS) {
      setTooLong(true);
      return;
    }
    setTooLong(false);
    pendingDigits.current = raw.slice(0, caret).replace(/\D/g, "").length;
    onChange(digits === "" ? null : Number(digits));
  };

  // Backspace or Delete next to a comma would only remove the comma, which re-appears; step over it instead.
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (input.selectionStart !== input.selectionEnd) return;
    const at = input.selectionStart ?? 0;
    if (event.key === "Backspace" && text[at - 1] === ",") {
      event.preventDefault();
      input.setSelectionRange(at - 1, at - 1);
    } else if (event.key === "Delete" && text[at] === ",") {
      event.preventDefault();
      input.setSelectionRange(at + 1, at + 1);
    }
  };

  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <div
        data-invalid={error ? "" : undefined}
        className={cn(
          "flex min-h-target items-center gap-2 rounded-control border border-edge bg-surface px-[12px]",
          "focus-within:border-primary focus-within:outline-2 focus-within:outline-focus focus-within:outline-offset-0",
          "data-invalid:border-bahaya data-invalid:shadow-[0_0_0_1px_var(--color-bahaya)]",
          disabled && "border-line bg-sunken",
        )}
      >
        <span aria-hidden className="text-base font-bold text-ink-soft">
          IDR
        </span>
        <input
          ref={inputRef}
          id={ids.control}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="done"
          placeholder="0"
          disabled={disabled}
          autoFocus={autoFocus}
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) }, showWords ? wordsId : undefined)}
          className="min-w-0 flex-1 bg-transparent py-2 text-right text-xl font-bold tabular-nums outline-none disabled:cursor-not-allowed disabled:text-placeholder"
        />
        <span aria-hidden className="text-base font-bold text-ink-soft">
          .00
        </span>
      </div>
      {showWords && (
        <p id={wordsId} className="min-h-[1.5em] text-base text-ink-soft">
          {words ? (
            <>
              Terbilang: <span className="font-bold text-ink">{words}</span>
            </>
          ) : (
            "Ketik jumlah dalam rupiah, tanpa sen."
          )}
        </p>
      )}
      {tooLong && (
        <p role="status" className="text-base font-semibold text-bahaya">
          Jumlah terlalu besar. Paling banyak {formatIDR(MAX_AMOUNT)}.
        </p>
      )}
    </Field>
  );
}
