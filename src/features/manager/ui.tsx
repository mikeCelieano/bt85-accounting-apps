"use client";

import { Fragment, useId, type ReactNode } from "react";
import { Banner, cn } from "@/components/ui";
import type { ApiError } from "@/lib/api";

export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("rounded-card border border-line bg-surface p-[16px]", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-lg font-bold text-ink [text-wrap:balance]">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-base text-ink-soft">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function ErrorBanner({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <Banner tone="danger" action={{ label: "Coba lagi", onClick: onRetry }}>
      {error.message}
    </Banner>
  );
}

export type Notice = { tone: "warning" | "danger"; text: string } | null;

export function NoticeBanner({ notice }: { notice: Notice }) {
  return notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null;
}

const FIGURE = /(-?IDR [\d,]+\.\d{2}|\d+(?:,\d+)?%)/;

/** A sentence with its amounts and percentages in bold, so a quiet line still shows the numbers. */
export function BoldFigures({ text }: { text: string }) {
  return text.split(FIGURE).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-bold whitespace-nowrap text-ink">
        {part}
      </strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
