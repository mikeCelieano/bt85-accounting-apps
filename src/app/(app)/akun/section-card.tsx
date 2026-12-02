import type { ReactNode } from "react";

export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-[16px] sm:p-[20px]">
      <h2 className="text-lg font-bold leading-snug text-ink">{title}</h2>
      {children}
    </section>
  );
}
