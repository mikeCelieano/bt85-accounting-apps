"use client";

import { Download, Share2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Banner, Button } from "@/components/ui";
import { toApiError, type ApiError } from "@/lib/api";
import { downloadFile, shareFile } from "@/features/manager/reports/deliver";
import { buildInvoiceFile, type InvoiceSource } from "./file";

export type DeliveryMode = "download" | "share";

type Ready = { file: File; kind: "downloaded" | "no-share" | "share" };

const canShare = (file: File) => typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

function DeliveryStatus({ error, ready, shareNote, onShare }: { error: ApiError | null; ready: Ready | null; shareNote: string | null; onShare: (file: File) => void }) {
  if (error) {
    return (
      <Banner tone="danger" title="PDF belum jadi">
        {error.message}
      </Banner>
    );
  }
  if (!ready) return null;
  if (ready.kind === "share") {
    return (
      <Banner tone="info" title="PDF siap dibagikan">
        <p>{ready.file.name}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button icon={Share2} onClick={() => onShare(ready.file)}>
            Bagikan sekarang
          </Button>
          <Button variant="secondary" icon={Download} onClick={() => downloadFile(ready.file)}>
            Unduh ke perangkat
          </Button>
        </div>
        {shareNote && <p className="mt-2 font-bold text-peringatan">{shareNote}</p>}
      </Banner>
    );
  }
  return (
    <Banner tone="success" title="PDF sudah diunduh" action={{ label: "Unduh lagi", onClick: () => downloadFile(ready.file) }}>
      <p>{ready.file.name}</p>
      {ready.kind === "no-share" && <p>Perangkat ini belum punya menu bagikan, jadi PDF diunduh.</p>}
    </Banner>
  );
}

/**
 * Builds an invoice PDF on demand. "download" saves it at once; "share" opens the device's share sheet, which only
 * works from a fresh tap, so the file waits behind a "Bagikan sekarang" button and falls back to a download.
 */
export function useInvoiceDelivery(): {
  busy: string | null;
  isBusy: (mode: DeliveryMode, id: string) => boolean;
  deliver: (id: string, source: InvoiceSource, mode: DeliveryMode) => Promise<void>;
  status: ReactNode;
} {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  async function deliver(id: string, source: InvoiceSource, mode: DeliveryMode) {
    setBusy(`${mode}:${id}`);
    setError(null);
    setReady(null);
    setShareNote(null);
    try {
      const built = await buildInvoiceFile(source);
      if (!(built instanceof File)) {
        setError(built);
        return;
      }
      if (mode === "share" && canShare(built)) {
        setReady({ file: built, kind: "share" });
        return;
      }
      downloadFile(built);
      setReady({ file: built, kind: mode === "share" ? "no-share" : "downloaded" });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(null);
    }
  }

  async function share(file: File) {
    const outcome = await shareFile(file);
    setShareNote(outcome === "failed" ? "PDF tidak bisa dibagikan. Pakai tombol Unduh ke perangkat." : null);
  }

  return {
    busy,
    isBusy: (mode, id) => busy === `${mode}:${id}`,
    deliver,
    status: <DeliveryStatus error={error} ready={ready} shareNote={shareNote} onShare={share} />,
  };
}
