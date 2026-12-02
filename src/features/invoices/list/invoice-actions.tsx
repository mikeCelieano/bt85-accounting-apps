"use client";

import { Ban, Banknote, Download, Pencil, Share2, Undo2 } from "lucide-react";
import { IconButton, IconButtonLink, cn } from "@/components/ui";
import type { InvoiceListRow } from "@/lib/api";
import type { useInvoiceDelivery } from "../pdf/use-invoice-delivery";

type Props = {
  row: InvoiceListRow;
  layout: "table" | "stack";
  delivery: ReturnType<typeof useInvoiceDelivery>;
  onMarkPaid: (row: InvoiceListRow) => void;
  onUnmarkPaid: (row: InvoiceListRow) => void;
  onVoid: (row: InvoiceListRow) => void;
};

export function InvoiceActions({ row, layout, delivery, onMarkPaid, onUnmarkPaid, onVoid }: Props) {
  const table = layout === "table";
  const short = (text: string) => (table ? text : undefined);
  const fit = cn(table && "w-full gap-1.5! px-1.5!");
  const downloading = delivery.isBusy("download", row.id);
  const sharing = delivery.isBusy("share", row.id);
  const working = delivery.busy !== null;
  const open = row.payment_status === "unpaid" || row.payment_status === "overdue";

  return (
    <div className={table ? "grid w-max grid-cols-[auto_auto] gap-2" : "flex flex-wrap justify-end"}>
      {open && <IconButton icon={Banknote} label="Tandai lunas" text={short("Lunas")} variant="secondary" className={fit} onClick={() => onMarkPaid(row)} />}
      {row.payment_status === "paid" && (
        <IconButton
          icon={Undo2}
          label="Batalkan tanda lunas"
          text={short("Batal lunas")}
          variant="secondary"
          className={cn(fit, table && "col-span-2")}
          onClick={() => onUnmarkPaid(row)}
        />
      )}
      {open && <IconButtonLink href={`/invoice/ubah/?id=${row.id}`} icon={Pencil} label="Ubah" variant="secondary" className={fit} />}
      <IconButton
        icon={Download}
        label={downloading ? "Menyiapkan PDF…" : "Unduh PDF"}
        text={short(downloading ? "Menyiapkan…" : "PDF")}
        variant="secondary"
        className={fit}
        aria-disabled={working || undefined}
        aria-busy={downloading || undefined}
        onClick={() => !working && void delivery.deliver(row.id, { id: row.id }, "download")}
      />
      <IconButton
        icon={Share2}
        label={sharing ? "Menyiapkan PDF…" : "Bagikan"}
        text={short(sharing ? "Menyiapkan…" : "Bagikan")}
        variant="secondary"
        className={fit}
        aria-disabled={working || undefined}
        aria-busy={sharing || undefined}
        onClick={() => !working && void delivery.deliver(row.id, { id: row.id }, "share")}
      />
      {open && <IconButton icon={Ban} label="Batalkan" variant="secondary" className={cn(fit, table && "col-span-2")} onClick={() => onVoid(row)} />}
    </div>
  );
}
