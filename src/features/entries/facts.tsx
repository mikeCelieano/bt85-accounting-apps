import type { ReactNode } from "react";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 px-3 py-2 sm:grid-cols-[9rem_1fr] sm:gap-3">
      <dt className="text-base text-ink-soft">{label}</dt>
      <dd className="text-base font-bold text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function FactList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line rounded-card border border-line">{children}</dl>;
}
