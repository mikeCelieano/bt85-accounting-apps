"use client";

import { useState } from "react";
import { Amount, Badge, Banner, Button, ConfirmDialog, Dialog } from "@/components/ui";
import { flushOutbox, listOutbox, removeFromOutbox, type OutboxItem } from "@/features/offline/outbox";
import { useOutbox } from "@/features/offline/use-outbox";
import { useMe } from "@/lib/auth";
import { formatDateLongSafe, formatDateTimeSafe } from "@/lib/format";
import { Fact, FactList } from "./facts";
import { KIND_LABEL } from "./labels";
import { partsFromOutbox } from "./line-model";
import { LinesTable } from "./lines-table";

type Props = {
  open: boolean;
  item: OutboxItem;
  onClose: () => void;
  onRepair: (item: OutboxItem) => void;
};

/** An entry saved on this phone that the server has not confirmed yet. */
export function OutboxDialog({ open, item: initial, onClose, onRepair }: Props) {
  const { user_id: userId } = useMe();
  const queued = useOutbox(userId);
  const item = queued?.find((entry) => entry.id === initial.id) ?? initial;
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const { payload, summary } = item;
  const parts = partsFromOutbox(item);
  const transfer = item.kind === "transfer";
  const tone = item.kind === "inflow" ? "masuk" : item.kind === "outflow" ? "keluar" : "pindah";

  const sendNow = async () => {
    setSending(true);
    setNote(null);
    try {
      await flushOutbox(userId, { retryFailed: true });
      const left = await listOutbox(userId);
      if (!left.some((entry) => entry.id === item.id)) onClose();
      else setNote("Belum bisa terkirim. Catatan tetap aman di HP dan akan dicoba lagi.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        title="Catatan di HP"
        onClose={onClose}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(true)}>
              Hapus dari HP
            </Button>
            <Button variant="secondary" onClick={() => onRepair(item)}>
              Perbaiki
            </Button>
            <Button loading={sending} loadingLabel="Mengirim…" onClick={() => void sendNow()}>
              Kirim sekarang
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {note && <Banner tone="info">{note}</Banner>}
          {item.status === "failed" ? (
            <Banner tone="danger" title="Perlu diperbaiki">
              {item.error}
            </Banner>
          ) : (
            <Banner tone="warning" title="Belum terkirim">
              Catatan ini tersimpan di HP dan akan terkirim otomatis saat internet kembali.
            </Banner>
          )}
          <div className="flex flex-col items-start gap-2">
            <Badge tone="warning">Belum terkirim</Badge>
            <Amount value={payload.amount} kind={tone} size="lg" showKind={false} />
          </div>
          <FactList>
            <Fact label="Tipe">{KIND_LABEL[item.kind]}</Fact>
            <Fact label="Tanggal">{formatDateLongSafe(payload.entry_date)}</Fact>
            {transfer ? (
              <>
                <Fact label="Dari kas">{summary.account}</Fact>
                <Fact label="Ke kas">{summary.counter_account}</Fact>
              </>
            ) : (
              <>
                <Fact label="Kas">{summary.account}</Fact>
                <Fact label="Kategori">{summary.category}</Fact>
                {parts.length === 0 && <Fact label="Rincian">{summary.subcategory}</Fact>}
                {parts.length === 0 && summary.item && <Fact label="Nama barang">{summary.item}</Fact>}
                {summary.employee && <Fact label="Untuk karyawan">{summary.employee}</Fact>}
              </>
            )}
            {"is_in_out" in payload && payload.is_in_out && <Fact label="Transaksi In-Out">Ya</Fact>}
            {payload.note && <Fact label="Deskripsi">{payload.note}</Fact>}
          </FactList>
          {parts.length > 0 && <LinesTable parts={parts} title="Rincian barang" total={payload.amount} />}
          <p className="text-base text-ink-soft">Disimpan di HP {formatDateTimeSafe(item.created_at)}.</p>
        </div>
      </Dialog>

      <ConfirmDialog
        open={removing}
        title="Hapus catatan ini dari HP?"
        confirmLabel="Ya, hapus"
        variant="danger"
        onConfirm={() => {
          setRemoving(false);
          void removeFromOutbox(userId, item.id);
          onClose();
        }}
        onDismiss={() => setRemoving(false)}
      >
        Catatan ini belum tersimpan di server. Jika dihapus, catatan hilang dan harus dicatat ulang.
      </ConfirmDialog>
    </>
  );
}
