"use client";

import { Download } from "lucide-react";
import { Button, PageHeader } from "@/components/ui";
import { useMe } from "@/lib/auth";
import { Section } from "../ui";
import { buildBackupFile } from "../reports/backup-file";
import { BUSY_LABEL, useFileExport } from "../reports/use-file-export";
import { ResetDataSection } from "./reset-data";

export function BackupView() {
  const me = useMe();
  const { busy, run, status } = useFileExport();

  const download = () => run("excel", () => buildBackupFile(me.today));

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageHeader title="Cadangan Data" backHref="/pengaturan/" />
      <Section title="Cadangan lengkap" description="Disarankan mengunduh cadangan data setiap minggu dan menyimpannya di tempat aman.">
        <div className="flex flex-col gap-3">
          <p className="text-base text-ink">
            File Excel berisi semua kas, kategori, pengguna, catatan (termasuk yang dihapus), customer, invoice, permintaan perubahan, dan riwayat perubahan. Tanda tangan dan logo tidak ikut tersimpan.
          </p>
          <Button size="lg" icon={Download} loading={busy === "excel"} loadingLabel={BUSY_LABEL} onClick={download} className="w-full sm:w-auto sm:self-start">
            Unduh cadangan data lengkap
          </Button>
        </div>
      </Section>
      {status}
      <ResetDataSection />
    </div>
  );
}
