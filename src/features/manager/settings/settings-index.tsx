import { ChevronRight, DatabaseBackup, FileText, IdCard, Tags, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";

const ITEMS = [
  { href: "/pengaturan/kas/", label: "Kas", description: "Kotak tunai dan rekening.", icon: Wallet },
  { href: "/pengaturan/kategori/", label: "Kategori", description: "Kategori, rincian, dan sales.", icon: Tags },
  { href: "/pengaturan/pengguna/", label: "Pengguna", description: "Staf, manager, dan password.", icon: Users },
  { href: "/pengaturan/karyawan/", label: "Karyawan", description: "Untuk pengeluaran per orang.", icon: IdCard },
  { href: "/pengaturan/invoice/", label: "Profil Perusahaan Saya", description: "Nama, alamat, dan logo invoice.", icon: FileText },
  { href: "/pengaturan/cadangan/", label: "Cadangan data", description: "Unduh salinan semua data.", icon: DatabaseBackup },
];

export function SettingsIndex() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageHeader title="Pengaturan" description="Pilih yang ingin Anda atur." />
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="flex min-h-target items-center gap-3 px-[16px] py-2 hover:bg-sunken">
              <item.icon aria-hidden className="size-6 shrink-0 text-primary" />
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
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
