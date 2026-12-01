"use client";

import { PenLine, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Button, ConfirmDialog, FileButton, Skeleton, useToast } from "@/components/ui";
import { deleteSignature, getSignature, messageFor, ok } from "@/lib/api";
import { IMAGE_ACCEPT } from "@/features/invoices/settings/image-tools";
import { SignatureDrawDialog } from "@/features/invoices/settings/signature-draw-dialog";
import { SignatureUploadDialog } from "@/features/invoices/settings/signature-upload-dialog";
import { NoticeBanner, Section, type Notice } from "../ui";
import { useApi } from "../use-api";

export function MySignature({ userId, hasSignature, onChanged }: { userId: string; hasSignature: boolean; onChanged: () => void }) {
  const [version, setVersion] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [uploading, setUploading] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const toast = useToast();
  const preview = useApi(
    () => (hasSignature ? getSignature(userId) : Promise.resolve(ok(null))),
    `my-signature:${userId}:${hasSignature}:${version}`,
  );

  const saved = () => {
    setDrawing(false);
    setUploading(null);
    setNotice(null);
    setVersion((current) => current + 1);
    toast.success("Tanda tangan tersimpan.");
    onChanged();
  };

  async function remove() {
    setBusy(true);
    const result = await deleteSignature();
    setBusy(false);
    setRemoving(false);
    if (result.ok) {
      setNotice(null);
      toast.success("Tanda tangan dihapus.");
      onChanged();
    } else {
      setNotice({ tone: "danger", text: messageFor(result.error.key) });
    }
  }

  return (
    <Section title="Tanda tangan saya" description="Dipakai di invoice yang Anda tandatangani." className="max-w-3xl">
      <div className="flex flex-col gap-4">
        <NoticeBanner notice={notice} />
        <div className="flex flex-col gap-4 md:flex-row md:items-stretch">
          <div className="flex min-h-32 items-center justify-center rounded-card border border-edge bg-white p-3 md:min-w-0 md:flex-1">
            {!hasSignature ? (
              <p className="text-base text-ink-soft">Belum ada tanda tangan</p>
            ) : preview.state.status === "error" ? (
              <Button variant="secondary" onClick={preview.reload}>
                Coba lagi
              </Button>
            ) : preview.data ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data URL held in memory, not a file for the image optimiser
              <img src={preview.data} alt="Tanda tangan Anda" className="max-h-24 max-w-full object-contain" />
            ) : (
              <Skeleton className="h-16 w-48" />
            )}
          </div>
          <div className="flex flex-col gap-2 md:w-64 md:shrink-0">
            <Button
              icon={PenLine}
              className="w-full"
              onClick={() => {
                setNotice(null);
                setDrawing(true);
              }}
            >
              Gambar tanda tangan
            </Button>
            <FileButton
              accept={IMAGE_ACCEPT}
              icon={Upload}
              className="w-full"
              onFile={(file) => {
                setNotice(null);
                setUploading(file);
              }}
            >
              Unggah foto
            </FileButton>
            {hasSignature && (
              <Button variant="ghost" icon={Trash2} className="w-full text-bahaya! hover:bg-bahaya-soft!" onClick={() => setRemoving(true)}>
                Hapus<span className="sr-only"> tanda tangan saya</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {drawing && <SignatureDrawDialog onClose={() => setDrawing(false)} onSaved={saved} />}
      {uploading && <SignatureUploadDialog file={uploading} replacing={hasSignature} onClose={() => setUploading(null)} onSaved={saved} />}

      <ConfirmDialog
        open={removing}
        title="Hapus tanda tangan Anda?"
        confirmLabel="Hapus tanda tangan"
        dismissLabel="Batal"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => void remove()}
        onDismiss={() => setRemoving(false)}
      >
        <p>Invoice baru belum bisa Anda tandatangani sampai tanda tangan disimpan lagi.</p>
      </ConfirmDialog>
    </Section>
  );
}
