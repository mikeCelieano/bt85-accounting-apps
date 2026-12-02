import type { ReactNode } from "react";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-x-3 py-2">
      <dt className="text-base text-balance text-ink-soft [overflow-wrap:anywhere]">{label}</dt>
      <dd className="text-base font-bold text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function FactList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line">{children}</dl>;
}
