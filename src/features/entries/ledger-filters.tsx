"use client";

import { SlidersHorizontal } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button, Checkbox, Combobox, cn, Select, SegmentedControl, type ComboOption } from "@/components/ui";
import type { KindFilter, LedgerFilters, LedgerSort, LedgerSortId } from "./ledger-model";

type FieldProps = {
  filters: LedgerFilters;
  onChange: (patch: Partial<LedgerFilters>) => void;
  showVoided: boolean;
  onShowVoided: (value: boolean) => void;
  categories: { value: string; label: string }[];
  rincian: ComboOption[];
  activeCount: number;
};

type PhoneProps = FieldProps & {
  /** The sort menu lives with the filters on a phone, so the list starts closer to the top. */
  sort: LedgerSort;
  onSortChange: (sort: LedgerSort) => void;
  /** The search field shown beside the filter button. */
  search: ReactNode;
};

const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "tanggal:desc", label: "Tanggal: Terbaru dulu" },
  { value: "tanggal:asc", label: "Tanggal: Terlama dulu" },
  { value: "nominal:desc", label: "Nominal: Terbesar dulu" },
  { value: "nominal:asc", label: "Nominal: Terkecil dulu" },
];

const KIND_OPTIONS = [
  { value: "all", label: "Semua" },
  { value: "inflow", label: "Pemasukan" },
  { value: "outflow", label: "Pengeluaran" },
  { value: "transfer", label: "Transfer" },
] as const;

/** The type filter as joined buttons; from tablet width up it sits in the sticky toolbar instead of the filter panel. */
export function KindSegments({ value, onChange }: { value: KindFilter; onChange: (value: KindFilter) => void }) {
  return <SegmentedControl legend="Tipe" options={[...KIND_OPTIONS]} value={value} onChange={onChange} />;
}

type ToggleProps = { open: boolean; panelId: string; activeCount: number; onToggle: () => void; className?: string };

function FilterToggle({ open, panelId, activeCount, onToggle, className }: ToggleProps) {
  return (
    <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={open} aria-controls={panelId} onClick={onToggle} className={className}>
      {activeCount > 0 ? `Saring catatan (${activeCount} aktif)` : "Saring catatan"}
    </Button>
  );
}

function CategoryFields({ filters, onChange, showVoided, onShowVoided, categories, rincian }: FieldProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto] xl:items-end">
      <Select label="Kategori" value={filters.categoryId} onChange={(event) => onChange({ categoryId: event.currentTarget.value, subcategoryId: "" })}>
        <option value="">Semua kategori</option>
        {categories.map((category) => (
          <option key={category.value} value={category.value}>
            {category.label}
          </option>
        ))}
      </Select>
      <Combobox
        label="Rincian"
        optional
        value={filters.subcategoryId}
        options={[{ value: "", label: "Semua rincian" }, ...rincian]}
        onChange={(subcategoryId) => onChange({ subcategoryId })}
      />
      <Checkbox label="Tampilkan yang dihapus" checked={showVoided} onChange={onShowVoided} />
    </div>
  );
}

/** On a phone the filters fold away behind one button, beside the search field, so the ledger stays near the top. */
export function PhoneLedgerFilters({ sort, onSortChange, search, ...fields }: PhoneProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { filters, onChange } = fields;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {search}
        <FilterToggle open={open} panelId={panelId} activeCount={fields.activeCount} onToggle={() => setOpen((value) => !value)} className="shrink-0" />
      </div>
      <div id={panelId} className={cn("flex-col gap-3 rounded-card border border-line bg-surface p-3", open ? "flex" : "hidden")}>
        <Select label="Tipe" value={filters.kind} onChange={(event) => onChange({ kind: event.currentTarget.value as KindFilter })}>
          {KIND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <CategoryFields {...fields} />
        <Select
          label="Urutkan"
          value={`${sort.id}:${sort.dir}`}
          onChange={(event) => {
            const [id, dir] = event.currentTarget.value.split(":");
            onSortChange({ id: id as LedgerSortId, dir: dir as LedgerSort["dir"] });
          }}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/** Shares a row with the page size control, so the filters cost one line while closed. */
export function DesktopLedgerFilters(fields: FieldProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="flex flex-col items-start gap-2">
      <FilterToggle open={open} panelId={panelId} activeCount={fields.activeCount} onToggle={() => setOpen((value) => !value)} />
      <div id={panelId} className={cn("w-[44rem] max-w-full rounded-card border border-line bg-surface p-3", open ? "block" : "hidden")}>
        <CategoryFields {...fields} />
      </div>
    </div>
  );
}
