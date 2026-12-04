import { formatIDR } from "@/lib/format";
import { shareText, type Node } from "./breakdown";
import { ChangeFigure } from "./change";

const HEAD = "px-3 py-2 font-bold text-ink";

/** The parts of the selection, a table from md up and a list below it; no border of its own because the panel is the card. */
export function ChildrenTable({ node, goodWhenUp, compared }: { node: Node; goodWhenUp: boolean; compared: boolean }) {
  const label = `Isi ${node.name}`;
  return (
    <>
      <table className="hidden w-full border-collapse text-base md:table">
        <caption className="sr-only">{label}</caption>
        <thead className="bg-sunken">
          <tr>
            <th scope="col" className={`${HEAD} text-left`}>
              Nama
            </th>
            {["Nominal", "Bagian", "Catatan", ...(compared ? ["Perubahan"] : [])].map((header) => (
              <th key={header} scope="col" className={`${HEAD} text-right`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {node.children.map((row) => (
            <tr key={row.id} className="border-t border-line">
              <td className="px-3 py-2 font-semibold text-ink [overflow-wrap:anywhere]">{row.name}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums text-ink">{formatIDR(row.amount)}</td>
              <td className="px-3 py-2 text-right font-bold tabular-nums text-ink">{shareText(row.amount, node.amount)}</td>
              <td className="px-3 py-2 text-right font-bold tabular-nums text-ink">{row.count}</td>
              {compared && (
                <td className="px-3 py-2 text-right">
                  <ChangeFigure current={row.amount} previous={row.previousAmount} goodWhenUp={goodWhenUp} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/30 bg-sunken font-bold text-ink">
            <td className="px-3 py-2">Total</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatIDR(node.amount)}</td>
            <td />
            <td className="px-3 py-2 text-right tabular-nums">{node.count}</td>
            {compared && <td />}
          </tr>
        </tfoot>
      </table>

      <ul aria-label={label} className="flex flex-col divide-y divide-line border-y border-line md:hidden">
        {node.children.map((row) => (
          <li key={row.id} className="flex flex-col gap-0.5 py-2.5">
            <div className="flex items-start justify-between gap-x-3">
              <span className="min-w-0 flex-1 font-semibold text-ink [overflow-wrap:anywhere]">{row.name}</span>
              <span className="max-w-[60%] shrink-0 text-right text-lg font-bold leading-snug tabular-nums text-ink [overflow-wrap:anywhere]">{formatIDR(row.amount)}</span>
            </div>
            <p className="text-ink-soft">
              Bagian: <span className="font-bold text-ink">{shareText(row.amount, node.amount)}</span> · Catatan: <span className="font-bold text-ink">{row.count}</span>
              {compared && (
                <>
                  {" "}
                  · Perubahan: <ChangeFigure current={row.amount} previous={row.previousAmount} goodWhenUp={goodWhenUp} />
                </>
              )}
            </p>
          </li>
        ))}
        <li className="flex items-start justify-between gap-x-3 bg-sunken py-2.5 font-bold text-ink">
          <span>Total</span>
          <span className="text-right tabular-nums [overflow-wrap:anywhere]">
            {formatIDR(node.amount)} · {node.count} catatan
          </span>
        </li>
      </ul>
    </>
  );
}
