"use client";

import { useState } from "react";
import { Amount, Badge, Banner, Button, ConfirmDialog, Dialog } from "@/components/ui";
import { cancelChangeRequest, type ChangeRequestListRow } from "@/lib/api";
import { formatDateLong, formatDateTime } from "@/lib/format";
import { Fact, FactList } from "./facts";
import { KIND_LABEL, NEEDS_INTERNET } from "./labels";
import { partsFromEntry } from "./line-model";
import { LinesTable } from "./lines-table";

type Props = {
  open: boolean;
  request: ChangeRequestListRow;
  onClose: () => void;
  onWithdrawn: () => void;
};

/** A new entry for another date, sent to a manager and not decided yet. */
export function ProposalDialog({ open, request, onClose, onWithdrawn }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transfer = request.entry_kind === "transfer";
  const parts = partsFromEntry(request.entry_lines ?? []);
  const tone = request.entry_kind === "inflow" ? "masuk" : request.entry_kind === "outflow" ? "keluar" : "pindah";

  const withdraw = async () => {
    if (!navigator.onLine) {
      setConfirming(false);
      setError(NEEDS_INTERNET);
      return;
    }
    setWorking(true);
    const result = await cancelChangeRequest(request.id);
    setWorking(false);
    setConfirming(false);
    if (result.ok) onWithdrawn();
    else setError(result.error.message);
  };

  return (
    <>
      <Dialog
        open={open}
        title="Pengajuan Catatan"
        onClose={onClose}
        footer={
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Tarik pengajuan
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          {error && <Banner tone="danger">{error}</Banner>}
          <div className="flex flex-col items-start gap-2">
            <Badge tone="warning">Menunggu persetujuan</Badge>
            <Amount value={request.entry_amount ?? 0} kind={tone} size="lg" showKind={false} />
          </div>
          <FactList>
            <Fact label="Tipe">{KIND_LABEL[request.entry_kind]}</Fact>
            {request.entry_date && <Fact label="Tanggal">{formatDateLong(request.entry_date)}</Fact>}
            {transfer ? (
              <>
                <Fact label="Dari kas">{request.entry_account_name}</Fact>
                <Fact label="Ke kas">{request.entry_counter_account_name}</Fact>
              </>
            ) : (
              <>
                <Fact label="Kas">{request.entry_account_name}</Fact>
                <Fact label="Kategori">{request.entry_category_name}</Fact>
                {parts.length === 0 && <Fact label="Rincian">{request.entry_subcategory_name}</Fact>}
                {parts.length === 0 && request.entry_item_name && <Fact label="Nama barang">{request.entry_item_name}</Fact>}
                {request.entry_employee_name && <Fact label="Untuk karyawan">{request.entry_employee_name}</Fact>}
              </>
            )}
            {request.entry_is_in_out && <Fact label="Transaksi In-Out">Ya</Fact>}
            {request.entry_note && <Fact label="Deskripsi">{request.entry_note}</Fact>}
            <Fact label="Alasan pengajuan">{request.reason}</Fact>
          </FactList>
          {parts.length > 0 && <LinesTable parts={parts} title="Rincian barang" total={request.entry_amount ?? 0} />}
          <p className="text-base text-ink-soft">Dikirim {formatDateTime(request.requested_at)}. Belum masuk ke saldo sampai manager menyetujuinya.</p>
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirming}
        title="Tarik pengajuan ini?"
        confirmLabel="Ya, tarik pengajuan"
        variant="danger"
        loading={working}
        loadingLabel="Menarik…"
        onConfirm={() => void withdraw()}
        onDismiss={() => setConfirming(false)}
      >
        Pengajuan ini tidak jadi dikirim ke manager dan tidak akan masuk ke saldo. Anda bisa mengajukannya lagi nanti.
      </ConfirmDialog>
    </>
  );
}
