import {
  BookUser,
  Building2,
  CalendarDays,
  CalendarRange,
  CalendarClock,
  DatabaseBackup,
  FilePlus2,
  FileText,
  IdCard,
  Inbox,
  LayoutDashboard,
  Plus,
  Smartphone,
  Tags,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { MyContext } from "@/lib/auth";

export const ROLE_LABEL: Record<MyContext["role"], string> = { manager: "Manager", staff: "Staf" };

export type NavLink = {
  key: string;
  href: string;
  label: string;
  /** Page title when the label alone is ambiguous (the phone top bar shows it). */
  title?: string;
  icon: LucideIcon;
  /** Set for a kas link: it is active on `/kas/` with this `id` in the query. */
  kasId?: string;
  /** Active only on this exact path, so "Akun saya" does not light up on the install guide. */
  exact?: boolean;
  /** Other path prefixes that keep this link active, e.g. the edit page of the list it belongs to. */
  alsoActiveOn?: string[];
};

export type NavSection = {
  id: string;
  title: string;
  items: NavLink[];
  emptyText?: string;
  /** Shown under `emptyText` while the group has no links. */
  emptyAction?: NavLink;
  /** The heading stays plain text and the links stay visible. */
  alwaysOpen?: boolean;
};

const permintaan: NavLink = { key: "permintaan", href: "/permintaan/", label: "Permintaan Perubahan", icon: Inbox };

const LAPORAN: NavLink[] = [
  { key: "harian", href: "/laporan-kas/harian/", label: "Harian", title: "Laporan Kas Harian", icon: CalendarDays },
  { key: "bulanan", href: "/laporan-kas/bulanan/", label: "Bulanan", title: "Laporan Kas Bulanan", icon: CalendarRange },
  { key: "tahunan", href: "/laporan-kas/tahunan/", label: "Tahunan", title: "Laporan Kas Tahunan", icon: CalendarClock },
  { key: "dasbor", href: "/dasbor/", label: "Dasbor", icon: LayoutDashboard },
];

const INVOICE: NavLink[] = [
  { key: "invoice-baru", href: "/invoice/baru/", label: "Buat Invoice", icon: FilePlus2 },
  { key: "invoice-daftar", href: "/invoice/", label: "Daftar Invoice", icon: FileText, exact: true, alsoActiveOn: ["/invoice/ubah/"] },
  { key: "invoice-customer", href: "/invoice/customer/", label: "Daftar Customer", icon: BookUser },
];

const PENGATURAN: NavLink[] = [
  { key: "pengaturan-kas", href: "/pengaturan/kas/", label: "Kas", title: "Pengaturan Kas", icon: Wallet },
  { key: "pengaturan-kategori", href: "/pengaturan/kategori/", label: "Kategori", title: "Pengaturan Kategori", icon: Tags },
  { key: "pengaturan-pengguna", href: "/pengaturan/pengguna/", label: "Pengguna", title: "Pengaturan Pengguna", icon: Users },
  { key: "pengaturan-karyawan", href: "/pengaturan/karyawan/", label: "Karyawan", title: "Pengaturan Karyawan", icon: IdCard },
  { key: "cadangan", href: "/pengaturan/cadangan/", label: "Cadangan data", icon: DatabaseBackup },
  { key: "pengaturan-invoice", href: "/pengaturan/invoice/", label: "Profil Perusahaan Saya", icon: Building2 },
];

const AKUN: NavLink[] = [
  { key: "akun", href: "/akun/", label: "Akun saya", icon: UserRound, exact: true },
  { key: "pasang", href: "/akun/pasang/", label: "Pasang aplikasi", icon: Smartphone },
];

export function navSections(me: Pick<MyContext, "role" | "accounts">): NavSection[] {
  const manager = me.role === "manager";
  return [
    {
      id: "kas",
      title: "BUKU KAS",
      alwaysOpen: true,
      items: me.accounts.map((account) => ({
        key: `kas-${account.id}`,
        href: `/kas/?id=${encodeURIComponent(account.id)}`,
        label: account.name,
        icon: Wallet,
        kasId: account.id,
      })),
      emptyText: manager ? "Belum ada kas." : "Belum ada kas untuk Anda. Hubungi manager.",
      emptyAction: manager ? { key: "kas-baru", href: "/pengaturan/kas/", label: "Buat kas", icon: Plus } : undefined,
    },
    ...(manager ? [{ id: "laporan", title: "LAPORAN KAS", items: LAPORAN }] : []),
    ...(manager ? [{ id: "invoice", title: "INVOICE", items: INVOICE }] : []),
    { id: "permintaan", title: "PERMINTAAN", items: [permintaan] },
    ...(manager ? [{ id: "pengaturan", title: "PENGATURAN", items: PENGATURAN }] : []),
    { id: "akun", title: "AKUN", items: AKUN },
  ];
}

function withSlash(pathname: string): string {
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

export function isActiveLink(item: NavLink, pathname: string, kasId: string | null): boolean {
  const path = withSlash(pathname);
  if (item.kasId) return path === "/kas/" && kasId === item.kasId;
  if (item.alsoActiveOn?.some((prefix) => path.startsWith(prefix))) return true;
  return item.exact ? path === item.href : path.startsWith(item.href);
}

export function activeTitle(sections: NavSection[], pathname: string, kasId: string | null): string | null {
  for (const section of sections) {
    const hit = section.items.find((item) => isActiveLink(item, pathname, kasId));
    if (hit) return hit.title ?? hit.label;
  }
  return null;
}
