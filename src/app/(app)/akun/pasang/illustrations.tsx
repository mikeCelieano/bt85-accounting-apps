import Image from "next/image";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Download,
  Ellipsis,
  EllipsisVertical,
  Globe,
  Lock,
  Printer,
  Settings,
  Share,
  SquarePlus,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

function Frame({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="mt-3 flex items-center justify-center rounded-control border border-line bg-sunken p-[14px]">
      {children}
    </div>
  );
}

function Ring({ children }: { children: ReactNode }) {
  return <span className="inline-flex rounded-full bg-primary-soft p-2 text-primary ring-4 ring-primary">{children}</span>;
}

function AddressBar() {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 rounded-pill border-2 border-line bg-surface px-4 py-2">
      <Lock className="size-5 shrink-0 text-ink-soft" />
      <span className="h-3 flex-1 rounded-pill bg-line" />
    </span>
  );
}

export function BrowserBarIllustration({ icon: Icon = Globe, trailing }: { icon?: LucideIcon; trailing?: "dots" | "dots-vertical" }) {
  const Trailing = trailing === "dots" ? Ellipsis : EllipsisVertical;
  return (
    <Frame>
      <div className="flex w-full max-w-sm items-center gap-3">
        <Icon className="size-8 shrink-0 text-ink-soft" />
        <AddressBar />
        {trailing && (
          <Ring>
            <Trailing className="size-6" />
          </Ring>
        )}
      </div>
    </Frame>
  );
}

export function SafariOpenIllustration() {
  return <BrowserBarIllustration icon={Compass} />;
}

export function ShareToolbarIllustration() {
  return (
    <Frame>
      <div className="flex w-full max-w-sm items-center justify-around rounded-control bg-surface p-3 text-ink-soft">
        <ChevronLeft className="size-7" />
        <ChevronRight className="size-7" />
        <Ring>
          <Share className="size-7" />
        </Ring>
        <BookOpen className="size-7" />
        <Copy className="size-7" />
      </div>
    </Frame>
  );
}

type MenuRow = { label: string; icon?: LucideIcon; highlight?: boolean; indent?: boolean };

function MenuList({ rows }: { rows: MenuRow[] }) {
  return (
    <Frame>
      <ul className="flex w-full max-w-sm flex-col gap-2 rounded-control bg-surface p-3">
        {rows.map(({ label, icon: Icon, highlight, indent }) => (
          <li
            key={label}
            className={cn(
              "flex items-center gap-3 rounded-box px-3 py-2 text-base",
              indent && "ml-6",
              highlight ? "bg-primary-soft font-bold text-primary ring-4 ring-primary" : "text-ink-soft",
            )}
          >
            {Icon && <Icon className="size-6 shrink-0" />}
            <span className="[overflow-wrap:anywhere]">{label}</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function IosMenuIllustration() {
  return (
    <MenuList
      rows={[
        { label: "Salin", icon: Copy },
        { label: "Tambahkan ke Layar Utama", icon: SquarePlus, highlight: true },
        { label: "Cetak", icon: Printer },
      ]}
    />
  );
}

export function AndroidMenuIllustration() {
  return (
    <MenuList
      rows={[
        { label: "Setelan", icon: Settings },
        { label: "Instal aplikasi", icon: Download, highlight: true },
        { label: "Bagikan", icon: Share },
      ]}
    />
  );
}

export function WindowsMenuIllustration() {
  return (
    <MenuList
      rows={[
        { label: "Aplikasi", icon: SquarePlus },
        { label: "Pasang situs ini sebagai aplikasi", icon: Download, highlight: true, indent: true },
      ]}
    />
  );
}

export function ConfirmButtonIllustration({ label }: { label: string }) {
  return (
    <Frame>
      <div className="flex w-full max-w-sm flex-wrap items-center gap-[12px] rounded-control bg-surface p-[12px]">
        <Image src="/icons/icon-192.png" alt="" width={48} height={48} className="size-[48px] shrink-0 rounded-control" />
        <span translate="no" className="min-w-[4ch] flex-1 text-lg font-bold text-ink">
          BT85
        </span>
        <span className="rounded-control bg-primary px-[16px] py-2 text-base font-bold text-white ring-4 ring-primary/40">{label}</span>
      </div>
    </Frame>
  );
}
