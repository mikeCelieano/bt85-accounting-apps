"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./button";

export type SuccessCardProps = {
  title?: string;
  summary: ReactNode;
  action?: { label: string; onClick: () => void; loading?: boolean };
  children?: ReactNode;
};

export function SuccessCard({ title = "Tersimpan", summary, action, children }: SuccessCardProps) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.focus();
    // Haptic confirmation where the browser allows it; iOS Safari does not expose vibrate.
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(40);
  }, []);

  return (
    <section
      ref={ref}
      role="status"
      tabIndex={-1}
      className="flex flex-col items-center gap-3 rounded-card border border-masuk-edge bg-masuk-soft p-[20px] text-center"
    >
      <CircleCheck aria-hidden className="size-10 text-masuk" />
      <h2 className="text-xl font-bold text-masuk">{title}</h2>
      <div className="text-base text-ink">{summary}</div>
      {action && (
        <Button variant="secondary" size="lg" loading={action.loading} loadingLabel="Membatalkan…" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
      {children}
    </section>
  );
}
