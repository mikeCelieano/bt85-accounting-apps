"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/ui";
import { formatDateLong, formatDayOfMonth, formatIDR } from "@/lib/format";
import { MOVEMENT_LABEL } from "./labels";
import { placeText, type LedgerLine } from "./ledger-model";

const BLOCK: Record<LedgerLine["kind"], string> = {
  inflow: "bg-masuk text-white",
  outflow: "bg-keluar text-white",
  transfer: "bg-pindah text-white",
};

const COLOR: Record<LedgerLine["kind"], string> = {
  inflow: "text-masuk",
  outflow: "text-keluar",
  transfer: "text-pindah",
};

const ICON: Record<LedgerLine["kind"], LucideIcon> = {
  inflow: ArrowDownToLine,
  outflow: ArrowUpFromLine,
  transfer: ArrowLeftRight,
};

const CHIP = {
  info: "border-primary bg-primary-soft text-primary",
  warning: "border-peringatan-edge bg-peringatan-soft text-peringatan",
  danger: "border-bahaya-edge bg-bahaya-soft text-bahaya",
};

type Status = { text: string; tone: keyof typeof CHIP };

function statuses(line: LedgerLine): Status[] {
  const found: Status[] = [];
  if (line.isInOut) found.push({ text: "In-Out", tone: "info" });
  if (line.isInOutTotal) found.push({ text: "Otomatis", tone: "info" });
  if (line.source === "entry" && line.voided) found.push({ text: "Dihapus", tone: "danger" });
  if ((line.source === "entry" && line.pendingRequest) || line.source === "proposal") found.push({ text: "Menunggu persetujuan", tone: "warning" });
  if (line.source === "outbox") found.push({ text: line.failure ? "Perlu diperbaiki" : "Belum terkirim", tone: "warning" });
  return found;
}

// At enlarged text an amount may wrap, but only after "IDR " or a thousands comma, never inside a digit group.
function breakable(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let chunk = "";
  for (const char of text) {
    chunk += char;
    if (char === "," || char === " ") {
      parts.push(chunk, <wbr key={parts.length} />);
      chunk = "";
    }
  }
  if (chunk) parts.push(chunk);
  return parts;
}

function describe(line: LedgerLine): string {
  if (line.source === "outbox" && line.failure) return line.failure;
  if (line.isInOutTotal) return "Dihitung otomatis";
  return line.note ?? "";
}

/** A ledger row on a phone: one button that opens the details, where changing or cancelling lives. */
export function LedgerPhoneRow({ line, onOpen }: { line: LedgerLine; onOpen: (line: LedgerLine) => void }) {
  const voided = line.source === "entry" && line.voided;
  const Icon = ICON[line.kind];
  const place = placeText(line);
  const amount = `${line.signed < 0 ? "−" : "+"}${formatIDR(line.amount)}`;
  const balance = line.source === "entry" && line.balance !== null ? formatIDR(line.balance) : null;
  const note = describe(line);
  const failed = line.source === "outbox" && Boolean(line.failure);
  const long = formatDateLong(line.date);
  const found = statuses(line);
  const label = [MOVEMENT_LABEL[line.movement], long, place, amount, balance ? `saldo ${balance}` : null, ...found.map((status) => status.text), failed ? note : null]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={() => onOpen(line)}
      className="flex w-full items-stretch text-left text-base leading-snug hover:bg-sunken/50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
    >
      <span
        aria-hidden
        className={cn("flex min-w-[52px] shrink-0 flex-col items-center justify-center px-1 py-2 leading-none", voided ? "bg-sunken text-ink-soft" : BLOCK[line.kind])}
      >
        <span className="text-2xl font-bold tabular-nums">{formatDayOfMonth(line.date)}</span>
        <span className="mt-1 text-base">{long.split(",")[0].slice(0, 3)}</span>
      </span>
      <span aria-hidden className="@container grid min-w-0 flex-1 grid-cols-1 content-center px-3 py-2 @min-[28rem]:grid-cols-[1fr_auto] @min-[28rem]:gap-x-3">
        <span className={cn("flex min-w-0 items-center gap-1.5 text-lg font-bold leading-tight tabular-nums", voided ? "text-ink-soft line-through" : COLOR[line.kind])}>
          <Icon className="size-5 shrink-0" />
          <span className="min-w-0">{breakable(amount)}</span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 leading-tight">
          <span className={cn("min-w-0 [overflow-wrap:anywhere]", voided ? "text-ink-soft line-through" : "text-ink")}>{place}</span>
          {found.map((status) => (
            <span key={status.text} className={cn("rounded-box border px-[6px] text-base font-bold leading-[18px]", CHIP[status.tone])}>
              {status.text}
            </span>
          ))}
        </span>
        {note && <span className={cn("line-clamp-2 [overflow-wrap:anywhere]", failed ? "font-bold text-bahaya" : "text-ink-soft")}>{note}</span>}
        {balance && (
          <span className="text-right font-bold leading-tight tabular-nums text-ink @min-[28rem]:col-start-2 @min-[28rem]:row-start-1 @min-[28rem]:self-center">
            Saldo {balance}
          </span>
        )}
      </span>
    </button>
  );
}
