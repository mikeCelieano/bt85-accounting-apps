"use client";

import { Eye, Pencil, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, cn, DataTable, IconButton, ToneTag, type DataColumn, type RowTone, type SortState } from "@/components/ui";
import { formatDate, formatIDR, formatTime } from "@/lib/format";
import { placeText, type LedgerLine, type LedgerSort, type LedgerSortId } from "./ledger-model";
import { KIND_TONE, MOVEMENT_LABEL } from "./labels";
import { LedgerPhoneRow } from "./ledger-phone-row";

const TONE: Record<LedgerLine["kind"], RowTone> = { inflow: "in", outflow: "out", transfer: "transfer" };

const AMOUNT_COLOR: Record<LedgerLine["kind"], string> = {
  inflow: "text-masuk",
  outflow: "text-keluar",
  transfer: "text-pindah",
};

const SORT_IDS: LedgerSortId[] = ["tanggal", "nominal"];

function isDimmed(line: LedgerLine): boolean {
  return line.source !== "entry" || line.voided;
}

function recordedLine(line: LedgerLine): string | null {
  if (line.isInOutTotal) return "Dihitung otomatis";
  return line.recordedBy && line.recordedAt ? `Dicatat oleh ${line.recordedBy}, ${formatTime(line.recordedAt)}` : null;
}

function TypeCell({ line }: { line: LedgerLine }) {
  return <ToneTag kind={KIND_TONE[line.kind]} label={MOVEMENT_LABEL[line.movement]} />;
}

function CategoryCell({ line }: { line: LedgerLine }) {
  const struck = line.source === "entry" && line.voided;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={cn("[overflow-wrap:anywhere]", isDimmed(line) && "text-ink-soft", struck && "line-through")}>{placeText(line)}</span>
      {line.isInOut && <Badge tone="info">In-Out</Badge>}
      {line.isInOutTotal && <Badge tone="info">Otomatis</Badge>}
      {struck && <Badge tone="danger">Dihapus</Badge>}
      {((line.source === "entry" && line.pendingRequest) || line.source === "proposal") && <Badge tone="warning">Menunggu persetujuan</Badge>}
      {line.source === "outbox" && <Badge tone="warning">Belum terkirim</Badge>}
    </span>
  );
}

function DescriptionCell({ line }: { line: LedgerLine }) {
  const recorded = recordedLine(line);
  const voidReason = line.source === "entry" && line.voided ? line.voidReason : null;
  return (
    <span className={cn("flex flex-col gap-0.5 [overflow-wrap:anywhere]", isDimmed(line) && "text-ink-soft")}>
      {line.source === "outbox" && line.failure && (
        <span className="flex items-start gap-1.5 font-bold text-bahaya">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>Perlu diperbaiki: {line.failure}</span>
        </span>
      )}
      {line.note && <span>{line.note}</span>}
      {voidReason && <span>Alasan menghapus: {voidReason}</span>}
      {recorded && <span className={cn("text-ink-soft", !line.isInOutTotal && "hidden 2xl:block")}>{recorded}</span>}
    </span>
  );
}

function AmountCell({ line }: { line: LedgerLine }) {
  const struck = line.source === "entry" && line.voided;
  const color = isDimmed(line) ? "text-ink-soft" : AMOUNT_COLOR[line.kind];
  return (
    <span className={cn(color, struck && "line-through")}>
      {line.signed < 0 ? "−" : "+"}
      {formatIDR(line.amount)}
    </span>
  );
}

function BalanceCell({ line }: { line: LedgerLine }) {
  if (line.source === "entry" && line.balance !== null) return <span>{formatIDR(line.balance)}</span>;
  return (
    <span className="text-ink-soft">
      <span aria-hidden>–</span>
      <span className="sr-only">Tidak masuk ke saldo</span>
    </span>
  );
}

type Props = {
  lines: LedgerLine[];
  caption: string;
  loading: boolean;
  /** Earlier rows stay on screen, dimmed, while the new ones load. */
  busy: boolean;
  /** Where the column headers stick while scrolling; leave out to let them scroll away. */
  stickyHeaderTop?: string;
  sort: LedgerSort;
  onSortChange: (sort: LedgerSort) => void;
  toolbar?: ReactNode;
  empty: ReactNode;
  /** Whether the person may change this ledger row directly (then the action reads "Ubah", otherwise "Lihat"). */
  canChange: (line: LedgerLine) => boolean;
  onOpen: (line: LedgerLine) => void;
};

export function LedgerTable({ lines, caption, loading, busy, stickyHeaderTop, sort, onSortChange, toolbar, empty, canChange, onOpen }: Props) {
  const columns: DataColumn<LedgerLine>[] = [
    { id: "tipe", header: "Tipe", cell: (line) => <TypeCell line={line} />, className: "w-px whitespace-nowrap" },
    {
      id: "tanggal",
      header: "Tanggal",
      cell: (line) => <span className={cn("whitespace-nowrap", isDimmed(line) && "text-ink-soft")}>{formatDate(line.date)}</span>,
      sortValue: (line) => `${line.date}|${line.source === "entry" ? line.sortAt : (line.recordedAt ?? "")}`,
      sortAscLabel: "Terlama dulu",
      sortDescLabel: "Terbaru dulu",
      className: "w-px",
    },
    { id: "kategori", header: "Kategori", cell: (line) => <CategoryCell line={line} />, className: "min-w-[13rem]" },
    { id: "deskripsi", header: "Deskripsi", cell: (line) => <DescriptionCell line={line} />, className: "min-w-[9rem]" },
    {
      id: "nominal",
      header: "Nominal",
      cell: (line) => <AmountCell line={line} />,
      numeric: true,
      sortValue: (line) => line.signed,
      className: "w-px",
    },
    { id: "saldo", header: "Saldo", cell: (line) => <BalanceCell line={line} />, numeric: true, className: "w-px" },
  ];

  const handleSort = (next: SortState | null) => {
    const id = SORT_IDS.find((candidate) => candidate === next?.id);
    if (next && id) onSortChange({ id, dir: next.dir });
  };

  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={lines}
      rowKey={(line) => line.key}
      rowTone={(line) => (isDimmed(line) ? "neutral" : TONE[line.kind])}
      actionHeader="Ubah"
      renderAction={(line, layout) => {
        const direct = canChange(line);
        const verb = direct ? "Ubah" : "Lihat";
        const label = layout === "stack" ? verb : `${verb} ${MOVEMENT_LABEL[line.movement]} ${formatIDR(line.amount)}`;
        return (
          <IconButton
            icon={direct ? Pencil : Eye}
            label={label}
            showLabel={layout === "stack"}
            tooltip="left"
            variant="secondary"
            onClick={() => onOpen(line)}
          />
        );
      }}
      sort={sort}
      onSortChange={handleSort}
      loading={loading}
      busy={busy}
      stickyHeaderTop={stickyHeaderTop}
      dense
      hidePhoneSort
      phoneRow={(line) => <LedgerPhoneRow line={line} onOpen={onOpen} />}
      empty={empty}
      toolbar={toolbar}
      pageSizeOptions={[25, 50, 100, "all"]}
      defaultPageSize={50}
    />
  );
}
