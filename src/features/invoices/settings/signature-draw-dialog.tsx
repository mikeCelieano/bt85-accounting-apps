"use client";

import { Eraser } from "lucide-react";
import { useRef, useState } from "react";
import { Button, FormDialog } from "@/components/ui";
import { messageFor, saveSignature } from "@/lib/api";
import { ImageError, encodeSignature } from "./image-tools";
import { SignaturePad, type SignaturePadHandle } from "./signature-pad";

const UNREADABLE = "Tanda tangan tidak bisa diproses. Coba gambar lagi.";

export function SignatureDrawDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const pad = useRef<SignaturePadHandle>(null);
  const [hasInk, setHasInk] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const drawn = pad.current?.toCanvas();
    if (!drawn) return;
    setFailure(null);
    let dataUrl: string;
    try {
      dataUrl = encodeSignature(drawn, false).dataUrl;
    } catch (error) {
      setFailure(error instanceof ImageError ? error.message : UNREADABLE);
      return;
    }
    setBusy(true);
    const result = await saveSignature(dataUrl);
    setBusy(false);
    if (result.ok) {
      onSaved();
      return;
    }
    setFailure(result.error.key === "invalid_text" ? "Gambar tanda tangan tidak bisa diterima. Coba gambar lagi." : messageFor(result.error.key));
  }

  return (
    <FormDialog
      open
      size="lg"
      title="Gambar tanda tangan"
      submitLabel="Simpan tanda tangan"
      submitDisabled={!hasInk}
      dirty={hasInk}
      submitting={busy}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <p className="text-base text-ink-soft">Tanda tangan dengan jari, pena, atau mouse di kotak putih. Kalau kurang pas, tekan Ulangi.</p>
      <SignaturePad ref={pad} label="Kotak untuk menggambar tanda tangan" onInkChange={setHasInk} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="secondary" icon={Eraser} disabled={!hasInk || busy} onClick={() => pad.current?.clear()}>
          Ulangi
        </Button>
        {!hasInk && <p className="text-base text-ink-soft">Gambar tanda tangan dulu, lalu tekan Simpan tanda tangan.</p>}
      </div>
      <p className="text-base text-ink-soft">Tidak bisa menggambar di sini? Tekan Batal, lalu pilih Unggah foto.</p>
    </FormDialog>
  );
}
