"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "./button";

/** The last-resort screen when something unexpected breaks a page; it never shows technical details. */
export function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-card border border-line bg-surface px-[16px] py-8 text-center">
      <TriangleAlert aria-hidden className="size-8 text-peringatan" />
      <h1 className="text-xl font-bold text-ink">Maaf, halaman ini mengalami masalah.</h1>
      <p className="text-base text-ink-soft">Data Anda aman. Coba lagi, atau muat ulang halaman.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button size="lg" onClick={onRetry}>
          Coba lagi
        </Button>
        <Button size="lg" variant="secondary" icon={RefreshCw} onClick={() => window.location.reload()}>
          Muat ulang halaman
        </Button>
      </div>
    </div>
  );
}
