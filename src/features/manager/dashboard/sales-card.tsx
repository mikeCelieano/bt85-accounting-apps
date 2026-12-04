"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, DataTable, EmptyState, type DataColumn } from "@/components/ui";
import type { SalesPerformanceRow } from "@/lib/api";
import { formatIDR } from "@/lib/format";
import { percent } from "../numbers";
import { ChangeFigure } from "./change";
import { TableSection } from "./table-section";
import { comparableRows, isLinked, lacksRate, rateText, salesName, salesTakeaway, salesTotals } from "./sales";

const SETTINGS_PATH = "/pengaturan/karyawan/";

function SettingsLink() {
  return (
    <Link href={SETTINGS_PATH} className="hit-area font-bold text-primary underline underline-offset-2">
      Pengaturan → Karyawan
    </Link>
  );
}

const hasAlias = (row: SalesPerformanceRow) => isLinked(row) && row.sales_name.toLocaleLowerCase("id") !== row.employee_name?.toLocaleLowerCase("id");

function Name({ row, showAlias = true }: { row: SalesPerformanceRow; showAlias?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="font-semibold text-ink [overflow-wrap:anywhere]">{salesName(row)}</span>
      {showAlias && hasAlias(row) && <span className="text-ink-soft [overflow-wrap:anywhere]">Nama sales: {row.sales_name}</span>}
      {!isLinked(row) && <Badge tone="warning">Belum dihubungkan</Badge>}
    </div>
  );
}

function incentiveLine(row: SalesPerformanceRow): string {
  return row.rate !== null && row.incentive !== null ? `Insentif ${rateText(row)} · ${formatIDR(row.incentive)}` : "Insentif: –";
}

const CHANGE_COLUMN: DataColumn<SalesPerformanceRow> = {
  id: "change",
  header: "Perubahan",
  numeric: true,
  cell: (row) => <ChangeFigure current={row.amount} previous={row.previous_amount} goodWhenUp />,
};

export function SalesCard({ rows: all, compared }: { rows: SalesPerformanceRow[]; compared: boolean }) {
  const rows = comparableRows(all, compared);
  const totals = salesTotals(rows);
  const largest = Math.max(...rows.map((row) => row.amount), 1);
  const notes: ReactNode[] = [];
  if (rows.some((row) => !isLinked(row))) {
    notes.push(
      <p key="link" className="text-base text-ink-soft">
        Hubungkan nama sales ke karyawan di <SettingsLink /> agar insentifnya dihitung.
      </p>,
    );
  }
  if (rows.some(lacksRate)) {
    notes.push(
      <p key="rate" className="text-base text-ink-soft">
        Isi rate insentif di <SettingsLink />.
      </p>,
    );
  }
  if (rows.some((row) => row.rate_changed)) {
    notes.push(
      <p key="changed" className="text-base text-ink-soft">
        Rate berubah di periode ini. Insentif dihitung dengan rate yang berlaku di tanggal tiap catatan.
      </p>,
    );
  }

  return (
    <TableSection title="Performa Sales TO & insentif" description="Sales TO setiap karyawan pada periode ini, dan insentif dari rate di Pengaturan Karyawan.">
      {rows.length > 0 && <p className="text-base font-bold text-ink [text-wrap:pretty]">{salesTakeaway(rows)}</p>}
      <DataTable<SalesPerformanceRow>
        caption="Sales TO dan insentif setiap karyawan"
        columns={[
          { id: "employee", header: "Karyawan", cell: (row) => <Name row={row} /> },
          {
            id: "amount",
            header: "Sales TO",
            numeric: true,
            cell: (row) => (
              <span className="inline-flex items-center justify-end gap-2">
                <span aria-hidden className="h-2 w-16 shrink-0 rounded-full bg-sunken">
                  <span className="block h-2 rounded-full bg-primary" style={{ width: `${Math.max((row.amount / largest) * 100, row.amount > 0 ? 4 : 0)}%` }} />
                </span>
                {formatIDR(row.amount)}
              </span>
            ),
          },
          ...(compared ? [CHANGE_COLUMN] : []),
          { id: "share", header: "Bagian", numeric: true, cell: (row) => `${percent(totals.amount > 0 ? row.amount / totals.amount : 0)}%` },
          { id: "rate", header: "Rate", numeric: true, cell: (row) => rateText(row) },
          { id: "incentive", header: "Insentif", numeric: true, cell: (row) => (row.incentive === null ? "–" : formatIDR(row.incentive)) },
        ]}
        rows={rows}
        rowKey={(row) => row.subcategory_id}
        footer={{ amount: formatIDR(totals.amount), incentive: totals.incentive === null ? "–" : formatIDR(totals.incentive) }}
        hidePhoneSort
        empty={<EmptyState title="Belum ada Sales TO pada periode ini." />}
        phoneRow={(row) => (
          <div className="flex flex-col gap-1 px-3 py-2.5">
            <div className="flex items-start justify-between gap-x-3">
              <div className="min-w-0 flex-1">
                <Name row={row} showAlias={false} />
              </div>
              <span className="ml-auto max-w-[60%] shrink-0 text-right text-lg font-bold tabular-nums leading-snug text-ink [overflow-wrap:anywhere]">{formatIDR(row.amount)}</span>
            </div>
            {hasAlias(row) && <p className="text-ink-soft [overflow-wrap:anywhere]">Nama sales: {row.sales_name}</p>}
            <p className="text-ink-soft [overflow-wrap:anywhere]">{incentiveLine(row)}</p>
            {compared && (
              <p className="text-ink-soft">
                Perubahan: <ChangeFigure current={row.amount} previous={row.previous_amount} goodWhenUp />
              </p>
            )}
          </div>
        )}
      />
      {notes.length > 0 && <div className="flex flex-col gap-1.5">{notes}</div>}
    </TableSection>
  );
}
