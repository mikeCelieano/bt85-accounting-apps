"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Combobox, ConfirmDialog, MoneyInput, TextField } from "@/components/ui";
import { formatIDR } from "@/lib/format";
import { DESCRIPTION_MAX, FIELD_ID, UNIT_MAX, type ItemDraft, type ItemErrors } from "./form-model";

const UNIT_OPTIONS = ["pcs", "pak", "dus", "box", "lusin", "kg", "gram", "liter", "meter", "paket", "unit"].map((unit) => ({ value: unit, label: unit }));

export type ItemsEditorProps = {
  items: ItemDraft[];
  errors: Record<string, ItemErrors>;
  lineTotals: number[];
  onChange: (key: string, patch: Partial<Omit<ItemDraft, "key">>) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
};

const hasContent = (item: ItemDraft) => item.description.trim() !== "" || item.unit.trim() !== "" || item.unitPrice !== null;

export function ItemsEditor({ items, errors, lineTotals, onChange, onAdd, onRemove }: ItemsEditorProps) {
  const [removing, setRemoving] = useState<string | null>(null);
  const previousCount = useRef(items.length);

  useEffect(() => {
    if (items.length > previousCount.current) {
      const last = items[items.length - 1];
      document.getElementById(FIELD_ID.item(last.key, "description"))?.focus();
    }
    previousCount.current = items.length;
  }, [items]);

  const target = items.find((item) => item.key === removing) ?? null;
  const targetNumber = target ? items.indexOf(target) + 1 : 0;

  function askRemove(item: ItemDraft) {
    if (hasContent(item)) setRemoving(item.key);
    else onRemove(item.key);
  }

  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      <ol className="flex flex-col divide-y divide-line">
        {items.map((item, index) => {
          const error = errors[item.key] ?? {};
          return (
            <li key={item.key} className="@container flex flex-col gap-3 py-3 last:pb-0">
              {items.length > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-ink">Barang {index + 1}</h3>
                  <Button variant="ghost" icon={Trash2} onClick={() => askRemove(item)}>
                    Hapus
                  </Button>
                </div>
              )}
              <TextField
                id={FIELD_ID.item(item.key, "description")}
                label="Nama barang"
                autoCapitalize="sentences"
                value={item.description}
                maxLength={DESCRIPTION_MAX}
                autoComplete="off"
                error={error.description}
                onChange={(event) => onChange(item.key, { description: event.currentTarget.value })}
              />
              <div className="grid grid-cols-2 gap-2 @xl:grid-cols-[minmax(0,9rem)_minmax(0,8rem)_minmax(0,1fr)] @xl:gap-3">
                <Combobox
                  id={FIELD_ID.item(item.key, "unit")}
                  label="Satuan"
                  optional
                  allowCustom
                  options={UNIT_OPTIONS}
                  value={item.unit}
                  maxLength={UNIT_MAX}
                  placeholder="Pilih/ketik"
                  error={error.unit}
                  onChange={(unit) => onChange(item.key, { unit })}
                />
                <TextField
                  id={FIELD_ID.item(item.key, "quantity")}
                  label="Jumlah"
                  inputMode="decimal"
                  autoComplete="off"
                  value={item.quantity}
                  error={error.quantity}
                  onChange={(event) => onChange(item.key, { quantity: event.currentTarget.value })}
                />
                <div className="col-span-2 @xl:col-span-1">
                  <MoneyInput
                    id={FIELD_ID.item(item.key, "price")}
                    label="Harga satuan"
                    value={item.unitPrice}
                    error={error.price}
                    showWords={false}
                    onChange={(unitPrice) => onChange(item.key, { unitPrice })}
                  />
                </div>
              </div>
              <p className="flex flex-wrap items-baseline justify-end gap-x-3 text-base text-ink">
                <span className="font-bold">Subtotal</span>
                <span className="text-xl font-bold tabular-nums">{formatIDR(lineTotals[index] ?? 0)}</span>
              </p>
            </li>
          );
        })}
      </ol>

      <p className="text-base text-ink-soft">Ketik jumlah dalam rupiah, tanpa sen.</p>

      <Button variant="secondary" icon={Plus} onClick={onAdd} className="self-start">
        Tambah barang
      </Button>

      <ConfirmDialog
        open={target !== null}
        title="Hapus barang ini?"
        confirmLabel="Ya, hapus barang"
        variant="danger"
        onDismiss={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) onRemove(removing);
          setRemoving(null);
        }}
      >
        <p>
          Barang {targetNumber}
          {target?.description.trim() ? ` (${target.description.trim()})` : ""} akan dihapus dari invoice ini.
        </p>
      </ConfirmDialog>
    </div>
  );
}
