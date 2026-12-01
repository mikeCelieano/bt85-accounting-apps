"use client";

import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Banner, Button, SuccessCard } from "@/components/ui";
import { toApiError, type ApiError } from "@/lib/api";
import { canShareFile, downloadFile, shareFile } from "./deliver";

export type ExportJob = "pdf" | "excel";
export const BUSY_LABEL = "Menyiapkan file…";

type Ready = { file: File; canShare: boolean };

function ExportStatus({ error, ready, shareNote, onShare }: { error: ApiError | null; ready: Ready | null; shareNote: string | null; onShare: (file: File) => void }) {
  if (error) {
    return (
      <Banner tone="danger" title="File belum jadi">
        {error.message}
      </Banner>
    );
  }
  if (!ready) return null;
  if (!ready.canShare) {
    return (
      <Banner tone="success" title="File sudah diunduh" action={{ label: "Unduh lagi", onClick: () => downloadFile(ready.file) }}>
        {ready.file.name}
      </Banner>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <SuccessCard
        title="File siap"
        summary={`${ready.file.name}. Ketuk tombol di bawah untuk menyimpan atau membagikan.`}
        action={{ label: "Simpan atau bagikan file", onClick: () => onShare(ready.file) }}
      />
      <Button variant="secondary" icon={Download} onClick={() => downloadFile(ready.file)}>
        Unduh ke perangkat
      </Button>
      {shareNote && <Banner tone="warning">{shareNote}</Banner>}
    </div>
  );
}

/** Builds a file on demand and hands it over: a download on desktops, a share sheet on phones. */
export function useFileExport(): { busy: ExportJob | null; run: (job: ExportJob, build: () => Promise<File | ApiError>) => Promise<void>; status: ReactNode } {
  const [busy, setBusy] = useState<ExportJob | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  async function run(job: ExportJob, build: () => Promise<File | ApiError>) {
    setBusy(job);
    setError(null);
    setReady(null);
    setShareNote(null);
    try {
      const built = await build();
      if (built instanceof File) {
        const canShare = canShareFile(built);
        if (!canShare) downloadFile(built);
        setReady({ file: built, canShare });
      } else {
        setError(built);
      }
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(null);
    }
  }

  async function share(file: File) {
    const outcome = await shareFile(file);
    setShareNote(outcome === "failed" ? "File tidak bisa dibagikan. Pakai tombol Unduh ke perangkat." : null);
  }

  return { busy, run, status: <ExportStatus error={error} ready={ready} shareNote={shareNote} onShare={share} /> };
}
