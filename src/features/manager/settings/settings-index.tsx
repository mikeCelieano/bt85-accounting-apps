import { ChevronRight, DatabaseBackup, FileText, IdCard, Tags, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";

const ITEMS = [
  { href: "/pengaturan/kas/", label: "Kas", description: "Tambah atau ubah kotak tunai dan rekening, serta saldo awalnya.", icon: Wallet },
  { href: "/pengaturan/kategori/", label: "Kategori", description: "Kategori, rincian, dan daftar sales untuk mengelompokkan catatan.", icon: Tags },
  { href: "/pengaturan/pengguna/", label: "Pengguna", description: "Tambah staf atau manager, atur kas yang boleh dipakai, dan password.", icon: Users },
  { href: "/pengaturan/karyawan/", label: "Karyawan", description: "Daftar karyawan untuk mencatat pengeluaran per orang, misalnya uang makan.", icon: IdCard },
  { href: "/pengaturan/invoice/", label: "Profil Perusahaan Saya", description: "Nama, alamat, dan logo perusahaan di invoice.", icon: FileText },
  { href: "/pengaturan/cadangan/", label: "Cadangan data", description: "Unduh salinan semua data untuk disimpan di tempat aman.", icon: DatabaseBackup },
];

export function SettingsIndex() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageHeader title="Pengaturan" description="Pilih yang ingin Anda atur." />
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="flex min-h-target items-center gap-3 px-[16px] py-3 hover:bg-sunken">
              <item.icon aria-hidden className="size-6 shrink-0 text-primary" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-lg font-bold text-ink">{item.label}</span>
                <span className="text-base text-ink-soft">{item.description}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
