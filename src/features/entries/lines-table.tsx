"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/components/ui";
import { formatIDR } from "@/lib/format";
import type { LinePart } from "./line-model";

// An amount may wrap at enlarged text, but only after "IDR " or a thousands comma, never inside a digit group.
function breakable(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let chunk = "";
  for (const char of text) {
    chunk += char;
    if (char === "," || char === " ") {
      parts.push(chunk, <wbr key={parts.length} />);
      chunk = "";
    }
  }
  if (chunk) parts.push(chunk);
  return parts;
}

type Props = {
  parts: LinePart[];
  title: string;
  total: number;
  as?: "h3" | "h4";
  /** Heading step of an h3: 20px inside a dialog, 18px under the card titles of the request lists. */
  size?: "lg" | "xl";
  className?: string;
};

export function LinesTable({ parts, title, total, as: Heading = "h3", size = "xl", className }: Props) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("@container flex flex-col gap-2", className)}>
      <Heading id={headingId} className={cn("font-bold text-ink", Heading === "h4" ? "text-base" : size === "lg" ? "text-lg" : "text-xl")}>
        {title}
      </Heading>

      <table aria-labelledby={headingId} className="hidden w-full border-collapse text-base @min-[30rem]:table">
        <thead>
          <tr className="border-b border-line text-left text-ink-soft">
            <th scope="col" className="py-2 pr-3 font-normal">
              Rincian
            </th>
            <th scope="col" className="py-2 pr-3 font-normal">
              Nama barang
            </th>
            <th scope="col" className="py-2 text-right font-normal">
              Nominal
            </th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part, index) => (
            <tr key={index} className="border-b border-line align-baseline">
              <td className="py-2 pr-3 font-bold text-ink [overflow-wrap:anywhere]">{part.subcategory ?? "Rincian lain"}</td>
              <td className="py-2 pr-3 text-ink [overflow-wrap:anywhere]">
                {part.item ?? (
                  <>
                    <span aria-hidden>–</span>
                    <span className="sr-only">Tanpa nama barang</span>
                  </>
                )}
              </td>
              <td className="py-2 text-right font-bold tabular-nums text-ink">{breakable(formatIDR(part.amount))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2} className="py-2 pr-3 text-left font-bold text-ink">
              Total
            </th>
            <td className="py-2 text-right text-lg font-bold tabular-nums text-ink">{breakable(formatIDR(total))}</td>
          </tr>
        </tfoot>
      </table>

      <ul className="flex flex-col divide-y divide-line border-y border-line @min-[30rem]:hidden">
        {parts.map((part, index) => (
          <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
            <span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
              <span className="font-bold text-ink">{part.subcategory ?? "Rincian lain"}</span>
              {part.item && <span className="text-ink"> · {part.item}</span>}
            </span>
            <span className="font-bold tabular-nums text-ink">{breakable(formatIDR(part.amount))}</span>
          </li>
        ))}
        <li className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
          <span className="font-bold text-ink">Total</span>
          <span className="text-lg font-bold tabular-nums text-ink">{breakable(formatIDR(total))}</span>
        </li>
      </ul>
    </section>
  );
}
