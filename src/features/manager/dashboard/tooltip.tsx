import { formatIDR } from "@/lib/format";

/** Value first, then the name: the reader already has the chart and wants the number. */
export function TooltipBox({ title, lines }: { title: string; lines: { name: string; value: number }[] }) {
  return (
    <div className="rounded-control border border-edge bg-surface p-[10px] text-base text-ink shadow-raised">
      <p className="font-bold">{title}</p>
      {lines.map((line) => (
        <p key={line.name} className="tabular-nums">
          {line.name}: <span className="font-bold">{formatIDR(line.value)}</span>
        </p>
      ))}
    </div>
  );
}
