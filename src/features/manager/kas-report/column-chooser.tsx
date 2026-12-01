"use client";

import { Button, Checkbox, Dialog } from "@/components/ui";
import type { ReportColumn } from "./model";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Every column except the period, which always stays. */
  columns: ReportColumn[];
  hidden: readonly string[];
  onChange: (hidden: readonly string[]) => void;
};

export function ColumnChooser({ open, onClose, columns, hidden, onChange }: Props) {
  const shown = columns.filter((column) => !hidden.includes(column.id));
  const toggle = (id: string, show: boolean) => onChange(show ? hidden.filter((item) => item !== id) : [...hidden, id]);

  return (
    <Dialog
      open={open}
      title="Atur kolom"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={() => onChange([])}>
            Tampilkan semua
          </Button>
          <Button onClick={onClose}>Selesai</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-base text-ink">Pilih kolom yang mau ditampilkan di tabel. Pilihan ini diingat di perangkat ini. Unduhan PDF dan Excel tetap memuat semua kolom.</p>
        <ul className="flex flex-col gap-2">
          {columns.map((column) => {
            const last = shown.length === 1 && shown[0].id === column.id;
            return (
              <li key={column.id}>
                <Checkbox
                  label={column.header}
                  checked={!hidden.includes(column.id)}
                  disabled={last}
                  description={last ? "Minimal satu kolom harus tampil." : undefined}
                  onChange={(show) => toggle(column.id, show)}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
