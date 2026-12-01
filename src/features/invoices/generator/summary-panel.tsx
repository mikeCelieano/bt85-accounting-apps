"use client";

import { formatIDR } from "@/lib/format";
import { amountInWords } from "../labels";
import type { InvoiceTotals } from "../calc";

export type SummaryOptions = {
  discountOn: boolean;
  /** "Diskon (10%)" or "Diskon (Nominal)". */
  discountText: string;
  taxOn: boolean;
  taxText: string;
  shippingOn: boolean;
};

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-base text-ink">{label}</dt>
      <dd className="text-base font-bold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

/** The same lines, in the same order, that the PDF prints. */
export function SummaryLines({ totals, options }: { totals: InvoiceTotals; options: SummaryOptions }) {
  const words = amountInWords(totals.grand_total);
  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col gap-2">
        <Line label="Subtotal" value={formatIDR(totals.subtotal)} />
        {options.discountOn && <Line label={options.discountText} value={formatIDR(-totals.discount_amount)} />}
        {(options.discountOn || options.taxOn) && <Line label="Dasar pajak" value={formatIDR(totals.tax_base)} />}
        {options.taxOn && <Line label={options.taxText} value={formatIDR(totals.tax_amount)} />}
        {options.shippingOn && <Line label="Ongkos kirim" value={formatIDR(totals.shipping_amount)} />}
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 border-t-2 border-ink pt-2">
          <dt className="text-lg font-bold text-ink">Grand total</dt>
          <dd className="text-2xl font-bold tabular-nums text-ink">{formatIDR(totals.grand_total)}</dd>
        </div>
      </dl>
      {words && (
        <p className="text-base text-ink">
          Terbilang: <span className="font-bold">{words}</span>
        </p>
      )}
    </div>
  );
}
