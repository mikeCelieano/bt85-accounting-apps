"use client";

import { Plus, Trash2, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Amount, Button, Combobox, FieldError, MoneyInput } from "@/components/ui";
import type { ReferenceCategory } from "@/lib/api";
import { terbilang } from "@/lib/format";
import type { FormErrors } from "./form-model";
import {
  addLine,
  linesTotal,
  MAX_LINES,
  patchLine,
  removeLine,
  restoreLine,
  type FormLine,
  type LineField,
  type RemovedLine,
} from "./line-model";

type Props = {
  lines: FormLine[];
  category: ReferenceCategory;
  errors: FormErrors;
  onChange: (lines: FormLine[]) => void;
  /** Set only right after the box is ticked, so opening an existing list does not move focus. */
  focusKeyOnShow?: string | null;
  disabled?: boolean;
};

type Focus = { key: string; field: LineField };

export function LinesEditor({ lines, category, errors, onChange, focusKeyOnShow, disabled }: Props) {
  const listId = useId();
  const hintId = `${listId}-max`;
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const pendingFocus = useRef<Focus | null>(focusKeyOnShow ? { key: focusKeyOnShow, field: "subcategory" } : null);
  const [undo, setUndo] = useState<RemovedLine | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    rootRef.current?.querySelector<HTMLElement>(`[data-field="line:${target.key}:${target.field}"] :is(input, button)`)?.focus();
  });

  const rincian = category.subcategories.filter((sub) => !sub.per_employee).map((sub) => ({ value: sub.id, label: sub.name }));
  const total = linesTotal(lines);
  const words = total > 0 ? terbilang(total) : null;
  const atMax = lines.length >= MAX_LINES;
  const removable = lines.length > 2;

  const edit = (key: string, patch: Partial<Omit<FormLine, "key">>) => {
    setUndo(null);
    onChange(patchLine(lines, key, patch));
  };

  const add = () => {
    if (atMax) return;
    const next = addLine(lines);
    pendingFocus.current = { key: next[next.length - 1].key, field: "subcategory" };
    setUndo(null);
    onChange(next);
  };

  const remove = (key: string) => {
    const result = removeLine(lines, key);
    if (!result) return;
    const neighbour = result.lines[Math.min(result.removed.index, result.lines.length - 1)];
    pendingFocus.current = { key: neighbour.key, field: "subcategory" };
    setUndo(result.removed);
    onChange(result.lines);
  };

  const restore = () => {
    if (!undo) return;
    pendingFocus.current = { key: undo.line.key, field: "subcategory" };
    setUndo(null);
    onChange(restoreLine(lines, undo));
  };

  return (
    <fieldset ref={rootRef} className="flex min-w-0 flex-col gap-4 border-0 p-0">
      <legend className="mb-3 p-0 text-lg font-bold text-ink">Daftar barang</legend>
      {errors.list && <FieldError>{errors.list}</FieldError>}

      {lines.map((line, index) => {
        const headingId = `${listId}-${line.key}`;
        const own = errors.lines?.[line.key];
        const items = category.subcategories.find((sub) => sub.id === line.subcategoryId)?.items ?? [];
        const asksItem = items.some((item) => item.code !== "OTHERS");
        return (
          <div
            key={line.key}
            role="group"
            aria-labelledby={headingId}
            className="flex flex-col gap-2 border-t border-line pt-4 first-of-type:border-t-0 first-of-type:pt-0"
          >
            <p id={headingId} className="text-base font-bold text-ink">
              Barang {index + 1}
              <span className="sr-only"> dari {lines.length}</span>
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_13rem_6.5rem]">
              <div data-field={`line:${line.key}:subcategory`} className="md:col-start-1">
                <Combobox
                  label="Rincian"
                  value={line.subcategoryId || null}
                  options={rincian}
                  onChange={(subcategoryId) => edit(line.key, { subcategoryId, itemId: subcategoryId === line.subcategoryId ? line.itemId : "" })}
                  error={own?.subcategory}
                  disabled={disabled}
                />
              </div>
              {asksItem && (
                <div data-field={`line:${line.key}:item`} className="md:col-start-2">
                  <Combobox
                    label="Nama barang"
                    value={line.itemId || null}
                    options={items.map((item) => ({ value: item.id, label: item.name }))}
                    onChange={(itemId) => edit(line.key, { itemId })}
                    error={own?.item}
                    disabled={disabled}
                  />
                </div>
              )}
              <div data-field={`line:${line.key}:amount`} className="md:col-start-3">
                <MoneyInput label="Nominal" value={line.amount} onChange={(amount) => edit(line.key, { amount })} error={own?.amount} disabled={disabled} showWords={false} />
              </div>
              {removable && (
                <div className="flex flex-col gap-1 md:col-start-4">
                  <span aria-hidden className="hidden select-none text-base font-bold md:block">
                    {"\u00a0"}
                  </span>
                  <Button variant="secondary" size="touch" icon={Trash2} aria-label={`Hapus Barang ${index + 1}`} disabled={disabled} onClick={() => remove(line.key)} className="self-start md:self-stretch">
                    Hapus
                  </Button>
                </div>
              )}
            </div>
          </div>
        );
      })}

      <p role="status" className="sr-only">
        {undo ? `Barang ${undo.index + 1} dihapus.` : ""}
      </p>
      {undo && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="min-w-0 text-base text-ink">Barang {undo.index + 1} dihapus.</p>
          <Button variant="secondary" size="touch" icon={Undo2} aria-label={`Urungkan hapus Barang ${undo.index + 1}`} onClick={restore}>
            Urungkan
          </Button>
        </div>
      )}

      <div data-field="list" className="flex flex-col items-start gap-1">
        <Button
          variant="secondary"
          size="touch"
          icon={Plus}
          aria-disabled={atMax || undefined}
          aria-describedby={atMax ? hintId : undefined}
          disabled={disabled}
          onClick={add}
          className="w-full md:w-auto"
        >
          Tambah barang
        </Button>
        {atMax && (
          <p id={hintId} className="text-base text-ink-soft">
            Maksimal {MAX_LINES} barang.
          </p>
        )}
      </div>

      <div aria-live="polite" aria-atomic="true" className="flex flex-col gap-1 border-t border-line pt-3">
        <p className="text-base font-bold text-ink">Total</p>
        <Amount value={total} size="lg" />
        <p className="min-h-[1.5em] text-base text-ink-soft">
          {words && (
            <>
              Terbilang: <span className="font-bold text-ink">{words}</span>
            </>
          )}
        </p>
      </div>
    </fieldset>
  );
}
