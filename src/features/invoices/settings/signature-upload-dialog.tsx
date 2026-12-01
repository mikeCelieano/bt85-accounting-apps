"use client";

import { useEffect, useMemo, useState } from "react";
import { Checkbox, FieldError, FileButton, FormDialog } from "@/components/ui";
import { messageFor, saveSignature } from "@/lib/api";
import {
  IMAGE_ACCEPT,
  ImageError,
  SIGNATURE_MAX_HEIGHT,
  SIGNATURE_MAX_WIDTH,
  encodeSignature,
  isTransparent,
  loadFitted,
  yieldToPaint,
  type PreparedImage,
} from "./image-tools";

const SIGNATURE_TIP = "Foto tanda tangan di kertas putih dengan pencahayaan terang. PNG transparan memberi hasil terbaik.";

const UNREADABLE = "Gambar tidak bisa diproses. Pilih file lain.";

type Outcome = { image: PreparedImage } | { problem: string };

export function SignatureUploadDialog({
  file: first,
  replacing,
  onClose,
  onSaved,
}: {
  file: File;
  replacing: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [file, setFile] = useState(first);
  const [base, setBase] = useState<HTMLCanvasElement | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [clearPaper, setClearPaper] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await yieldToPaint();
      try {
        const canvas = await loadFitted(file, SIGNATURE_MAX_WIDTH, SIGNATURE_MAX_HEIGHT);
        if (!cancelled) setBase(canvas);
      } catch (error) {
        if (!cancelled) setLoadProblem(error instanceof ImageError ? error.message : UNREADABLE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const alreadyClear = useMemo(() => (base ? isTransparent(base) : false), [base]);
  const outcome = useMemo<Outcome | null>(() => {
    if (!base) return null;
    try {
      return { image: encodeSignature(base, clearPaper) };
    } catch (error) {
      return { problem: error instanceof ImageError ? error.message : UNREADABLE };
    }
  }, [base, clearPaper]);

  const image = outcome && "image" in outcome ? outcome.image : null;
  const problem = loadProblem ?? (outcome && "problem" in outcome ? outcome.problem : null);

  function choose(next: File) {
    setBase(null);
    setLoadProblem(null);
    setFailure(null);
    setFile(next);
  }

  async function submit() {
    if (!image) return;
    setBusy(true);
    setFailure(null);
    const result = await saveSignature(image.dataUrl);
    setBusy(false);
    if (result.ok) {
      onSaved();
      return;
    }
    setFailure(result.error.key === "invalid_text" ? "Gambar tanda tangan tidak bisa diterima. Coba pilih foto lain." : messageFor(result.error.key));
  }

  return (
    <FormDialog
      open
      title={`${replacing ? "Ganti" : "Unggah"} tanda tangan`}
      submitLabel="Simpan tanda tangan"
      dirty={image !== null}
      submitting={busy}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <p className="text-base text-ink-soft">{SIGNATURE_TIP}</p>
      <div className="flex min-h-36 items-center justify-center rounded-card border border-edge bg-white p-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL held in memory, not a file for the image optimiser
          <img src={image.dataUrl} alt="Pratinjau tanda tangan" className="max-h-40 max-w-full object-contain" />
        ) : (
          <p role="status" className="text-base text-ink-soft">
            {problem ? "Tidak ada pratinjau." : "Memproses gambar…"}
          </p>
        )}
      </div>
      {problem && <FieldError>{problem}</FieldError>}
      <Checkbox
        label="Hapus latar putih otomatis"
        description={alreadyClear ? "Gambar ini sudah punya latar transparan." : "Cocok untuk foto tanda tangan di kertas putih."}
        checked={clearPaper && !alreadyClear}
        disabled={alreadyClear}
        onChange={setClearPaper}
      />
      <div>
        <FileButton accept={IMAGE_ACCEPT} onFile={choose}>
          Pilih foto lain
        </FileButton>
      </div>
    </FormDialog>
  );
}
