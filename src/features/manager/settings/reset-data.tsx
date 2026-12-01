"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, FormDialog, PasswordField, TextField, useToast } from "@/components/ui";
import { closeLayersThen } from "@/components/ui/modal-history";
import { clearReferenceCache } from "@/features/entries/reference-data";
import { useOnline } from "@/features/offline/connectivity";
import { messageFor, resetData, toApiError, type ResetMode } from "@/lib/api";
import { useMe, useSession } from "@/lib/auth";
import { Section } from "../ui";
import { buildBackupFile } from "../reports/backup-file";
import { canShareFile, downloadFile, shareFile } from "../reports/deliver";

const CONFIRM_WORD = "CONFIRM";
const BACKUP_FAILED = "Cadangan gagal disimpan. Data tidak dihapus.";
const LEFTOVERS = "Data sudah direset, tetapi sebagian akun login belum terhapus. Tekan Reset sekarang sekali lagi untuk membereskannya.";

type Phase = "idle" | "backup" | "reset";

const COPY: Record<ResetMode, { title: string; button: string; summary: string; deleted: string[]; kept: string[]; done: string }> = {
  transactions: {
    title: "Reset data transaksi?",
    button: "Reset data transaksi",
    summary: "Menghapus semua kas, catatan, permintaan, customer, invoice, kategori tambahan, dan riwayat perubahan. Akun pengguna, profil perusahaan, logo, dan tanda tangan tetap.",
    deleted: [
      "Semua kas dan saldonya",
      "Semua catatan: pemasukan, pengeluaran, dan transfer",
      "Semua permintaan perubahan",
      "Semua customer dan invoice (nomor invoice mulai lagi dari 0001)",
      "Kategori tambahan",
      "Riwayat perubahan",
    ],
    kept: ["Semua akun pengguna", "Daftar karyawan", "Profil perusahaan dan logo", "Tanda tangan", "Kategori bawaan beserta Lainnya dan In-Out"],
    done: "Data transaksi sudah direset.",
  },
  full: {
    title: "Reset total?",
    button: "Reset total",
    summary: "Seperti hari pertama: semua data di atas ditambah semua akun selain akun Anda, profil perusahaan, logo, dan tanda tangan.",
    deleted: [
      "Semua kas dan saldonya",
      "Semua catatan: pemasukan, pengeluaran, dan transfer",
      "Semua permintaan perubahan",
      "Semua customer dan invoice (nomor invoice mulai lagi dari 0001)",
      "Kategori tambahan, dan nama kategori bawaan dikembalikan seperti awal",
      "Riwayat perubahan",
      "Semua akun pengguna selain akun Anda",
      "Daftar karyawan",
      "Profil perusahaan dan logo",
      "Semua tanda tangan, termasuk tanda tangan Anda",
    ],
    kept: ["Akun Anda, dengan password dan pengaturannya", "Kategori bawaan beserta Lainnya dan In-Out"],
    done: "Semua data sudah direset.",
  },
};

/** Hands the backup to the person: a share sheet on phones, a download on desktops. False means it was not saved. */
async function saveBackup(file: File): Promise<boolean> {
  try {
    if (canShareFile(file)) {
      const outcome = await shareFile(file);
      if (outcome === "shared") return true;
      if (outcome === "cancelled") return false;
    }
    downloadFile(file);
    return true;
  } catch {
    return false;
  }
}

function ResetDialog({ mode, onClose }: { mode: ResetMode; onClose: () => void }) {
  const me = useMe();
  const { refresh } = useSession();
  const router = useRouter();
  const toast = useToast();
  const copy = COPY[mode];
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    setFailure(null);
    setPhase("backup");

    let saved = false;
    try {
      const file = await buildBackupFile(me.today);
      saved = file instanceof File && (await saveBackup(file));
    } catch {
      saved = false;
    }
    if (!saved) {
      setPhase("idle");
      setFailure(BACKUP_FAILED);
      return;
    }

    setPhase("reset");
    const result = await resetData(mode, password, confirm).catch((error: unknown) => ({ ok: false as const, error: toApiError(error) }));
    if (!result.ok) {
      setPhase("idle");
      setFailure(messageFor(result.error.key));
      return;
    }

    clearReferenceCache();
    await refresh();
    if (result.data.auth_leftovers > 0) {
      setPhase("idle");
      setFailure(LEFTOVERS);
      return;
    }
    toast.success(copy.done);
    // Closing the dialog steps history back; navigating first would let that step undo the move.
    closeLayersThen(({ replace }) => {
      onClose();
      if (replace) router.replace("/");
      else router.push("/");
    });
  }

  return (
    <FormDialog
      open
      title={copy.title}
      submitLabel="Reset sekarang"
      submitVariant="danger"
      submitDisabled={password.length === 0 || confirm !== CONFIRM_WORD}
      submitting={phase !== "idle"}
      submittingLabel={phase === "backup" ? "Menyimpan cadangan…" : "Menghapus data…"}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-3 text-base text-ink">
        <div>
          <p className="font-bold">Yang akan dihapus</p>
          <ul className="mt-1 list-disc pl-6">
            {copy.deleted.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-bold">Yang tetap ada</p>
          <ul className="mt-1 list-disc pl-6">
            {copy.kept.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <p>Cadangan lengkap akan diunduh otomatis sebelum data dihapus. Tindakan ini tidak bisa dibatalkan.</p>
      </div>
      <PasswordField label="Password Anda" value={password} onChange={(event) => setPassword(event.currentTarget.value)} disabled={phase !== "idle"} />
      <TextField
        label="Ketik CONFIRM untuk melanjutkan"
        value={confirm}
        onChange={(event) => setConfirm(event.currentTarget.value)}
        disabled={phase !== "idle"}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
      />
    </FormDialog>
  );
}

export function ResetDataSection() {
  const online = useOnline();
  const [mode, setMode] = useState<ResetMode | null>(null);

  return (
    <Section
      title="Reset data"
      description="Hanya untuk memulai dari awal. Cadangan lengkap diunduh dulu sebelum apa pun dihapus."
      className="border-bahaya-edge!"
    >
      <div className="flex flex-col divide-y divide-line">
        {(["transactions", "full"] as const).map((item) => (
          <div key={item} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
            <h3 className="text-base font-bold text-ink">{COPY[item].button}</h3>
            <p className="text-base text-ink">{COPY[item].summary}</p>
            <Button variant="danger" disabled={!online} onClick={() => setMode(item)} className="w-full sm:w-auto sm:self-start">
              {COPY[item].button}
            </Button>
            {!online && <p className="text-base text-ink-soft">Butuh internet.</p>}
          </div>
        ))}
      </div>
      {mode && <ResetDialog key={mode} mode={mode} onClose={() => setMode(null)} />}
    </Section>
  );
}
