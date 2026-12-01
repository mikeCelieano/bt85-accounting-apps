"use client";

import { TriangleAlert } from "lucide-react";
import { useId } from "react";
import { Badge, Button } from "@/components/ui";
import { usePhoneLayout } from "@/features/entries/viewport";
import { daysBetween } from "@/features/manager/period";
import type { InvoiceListRow } from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";
import type { useInvoiceDelivery } from "../pdf/use-invoice-delivery";
import { InvoiceActions } from "./invoice-actions";

const VISIBLE_ROWS = 5;

type Props = {
  /** Every overdue invoice, oldest due date first. */
  rows: InvoiceListRow[];
  today: string;
  delivery: ReturnType<typeof useInvoiceDelivery>;
  onMarkPaid: (row: InvoiceListRow) => void;
  onShowAll: () => void;
};

function LateBadge({ row, today }: { row: InvoiceListRow; today: string }) {
  return (
    <span className="whitespace-nowrap">
      <Badge tone="danger">
        <TriangleAlert aria-hidden className="size-4 shrink-0" />
        Telat {daysBetween(row.due_date, today)} hari
      </Badge>
    </span>
  );
}

export function OverdueSection({ rows, today, delivery, onMarkPaid, onShowAll }: Props) {
  const phone = usePhoneLayout();
  const headingId = useId();
  const shown = rows.slice(0, VISIBLE_ROWS);
  const total = rows.reduce((sum, row) => sum + row.grand_total, 0);
  const actions = (row: InvoiceListRow) => (
    <InvoiceActions row={row} layout={phone ? "stack" : "table"} essential delivery={delivery} onMarkPaid={onMarkPaid} onUnmarkPaid={() => undefined} onVoid={() => undefined} />
  );

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-card border border-l-4 border-line border-l-peringatan-edge bg-surface p-[16px]">
      <div className="flex flex-col gap-0.5">
        <h2 id={headingId} className="text-lg font-bold text-ink">
          Perlu ditagih
        </h2>
        <p className="text-base text-ink [overflow-wrap:anywhere]">
          {rows.length} invoice lewat jatuh tempo · Total <span className="font-bold tabular-nums">{formatIDR(total)}</span>
        </p>
      </div>

      {phone ? (
        <ul className="flex flex-col gap-3">
          {shown.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 rounded-control border border-line p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-bold [overflow-wrap:anywhere]">{row.number}</span>
                <span className="font-bold tabular-nums">{formatIDR(row.grand_total)}</span>
              </div>
              <span className="text-base text-ink [overflow-wrap:anywhere]">{row.customer_name}</span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-base text-ink">
                  Jatuh tempo <span className="tabular-nums">{formatDate(row.due_date)}</span>
                </span>
                <LateBadge row={row} today={today} />
              </div>
              {actions(row)}
            </li>
          ))}
        </ul>
      ) : (
        <table className="w-full border-collapse text-left text-base">
          <caption className="sr-only">Invoice yang lewat jatuh tempo, yang paling lama dulu</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="px-2 py-2 font-bold">
                No. Invoice
              </th>
              <th scope="col" className="px-2 py-2 font-bold">
                Customer
              </th>
              <th scope="col" className="px-2 py-2 font-bold">
                Jatuh tempo
              </th>
              <th scope="col" className="px-2 py-2 text-right font-bold">
                Total
              </th>
              <th scope="col" className="px-2 py-2 text-right font-bold">
                Aksi
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id} className="border-t border-line align-middle">
                <td className="px-2 py-2 font-bold whitespace-nowrap">{row.number}</td>
                <td className="px-2 py-2 [overflow-wrap:anywhere]">{row.customer_name}</td>
                <td className="px-2 py-2">
                  <div className="flex flex-col items-start gap-1">
                    <span className="tabular-nums">{formatDate(row.due_date)}</span>
                    <LateBadge row={row} today={today} />
                  </div>
                </td>
                <td className="px-2 py-2 text-right font-bold tabular-nums whitespace-nowrap">{formatIDR(row.grand_total)}</td>
                <td className="px-2 py-2 xl:whitespace-nowrap">
                  <div className="flex justify-end">{actions(row)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {rows.length > VISIBLE_ROWS && (
        <Button variant="secondary" size="lg" onClick={onShowAll} className="w-full sm:w-auto sm:self-start">
          Lihat semua ({rows.length})
        </Button>
      )}
    </section>
  );
}
