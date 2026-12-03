"use client";

import { useState } from "react";
import { Amount, Banner, Button, ConfirmDialog, Dialog, SkeletonList, TextArea, ToneTag } from "@/components/ui";
import {
  getEntry,
  listEntries,
  restoreEntry,
  voidEntry,
  type EntryKind,
  type EntryListRow,
  type ReferenceData,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatDateLong, formatDateTime, formatIDR } from "@/lib/format";
import { ChangeRequestDialog } from "./change-request-dialog";
import { EditEntryDialog } from "./edit-entry-dialog";
import { EntryHistory } from "./entry-history";
import { Fact, FactList } from "./facts";
import { REASON_MAX, withEntryItem } from "./form-model";
import { DELETE_CONSEQUENCE, KIND_TONE, NEEDS_INTERNET } from "./labels";
import { partsFromEntry } from "./line-model";
import { LinesTable } from "./lines-table";
import { entryRights } from "./permissions";
import { useAsyncData } from "./use-async";
import { useLayer } from "./use-layer";

function InOutOutflows({ row }: { row: EntryListRow }) {
  const list = useAsyncData(`${row.id}:${row.version}`, () =>
    listEntries({ kind: "outflow", from: row.entry_date, to: row.entry_date, account_id: row.account_id, limit: 999 }),
  );
  const rows = list.data?.ok ? list.data.data.rows.filter((item) => item.is_in_out) : [];
  return (
    <section aria-labelledby="pengeluaran-in-out" className="flex flex-col gap-2">
      <h3 id="pengeluaran-in-out" className="text-xl font-bold text-ink">
        Pengeluaran In-Out
      </h3>
      {list.loading ? (
        <SkeletonList rows={2} />
      ) : !list.data?.ok ? (
        <Banner tone="info" action={{ label: "Coba lagi", onClick: list.reload }}>
          {list.data?.error.message}
        </Banner>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line">
          {rows.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-base">
              <span className="min-w-0 [overflow-wrap:anywhere]">{item.note ?? item.subcategory_name ?? "Pengeluaran In-Out"}</span>
              <span className="font-bold tabular-nums">{formatIDR(item.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryFacts({ row }: { row: EntryListRow }) {
  const transfer = row.kind === "transfer";
  const parts = partsFromEntry(row.lines ?? []);
  const changed = row.version > 1 && row.updated_by_name && !row.is_in_out_total;
  return (
    <div className="flex flex-col gap-3">
      <FactList>
        <Fact label="Tanggal">{formatDateLong(row.entry_date)}</Fact>
        {transfer ? (
          <>
            <Fact label="Dari kas">{row.account_name}</Fact>
            <Fact label="Ke kas">{row.counter_account_name}</Fact>
          </>
        ) : (
          <>
            <Fact label="Kas">{row.account_name}</Fact>
            <Fact label="Kategori">{row.category_name}</Fact>
            {parts.length === 0 && <Fact label={row.category_code === "SALES_TO" ? "Nama sales" : "Rincian"}>{row.subcategory_name}</Fact>}
            {parts.length === 0 && row.item_name && <Fact label="Nama barang">{row.item_name}</Fact>}
            {row.employee_name && <Fact label="Untuk karyawan">{row.employee_name}</Fact>}
          </>
        )}
        {row.is_in_out && <Fact label="Transaksi In-Out">Ya</Fact>}
        {row.note && <Fact label="Deskripsi">{row.note}</Fact>}
      </FactList>
      {parts.length > 0 && <LinesTable parts={parts} title="Rincian barang" total={row.amount} />}
      <p className="text-base text-ink-soft">
        {row.created_by_name && !row.is_in_out_total ? `Dicatat oleh ${row.created_by_name}, ${formatDateTime(row.created_at)}` : "Dihitung otomatis"}
      </p>
      {changed && (
        <p className="text-base text-ink-soft">
          Terakhir diubah oleh {row.updated_by_name}, {formatDateTime(row.updated_at)}
        </p>
      )}
    </div>
  );
}

type Props = {
  open: boolean;
  target: { kind: EntryKind; id: string };
  reference: ReferenceData | null;
  today: string;
  onClose: () => void;
  /** An action succeeded: close, show the message and reload the ledger. An empty message only reloads. */
  onChanged: (message: string) => void;
};

type ActionError = { message: string; conflict: boolean };

export function DetailDialog({ open, target, reference, today, onClose, onChanged }: Props) {
  const me = useMe();
  const entry = useAsyncData(`${target.kind}:${target.id}`, () => getEntry(target.kind, target.id));
  const edit = useLayer();
  const request = useLayer();
  const [confirm, setConfirm] = useState<"void" | "restore" | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<ActionError | null>(null);

  const row = entry.data?.ok ? entry.data.data : null;
  const rights = row ? entryRights(row, me, today) : null;

  const closeConfirm = () => {
    setConfirm(null);
    setReason("");
    setReasonError(null);
  };

  const finish = (message: string) => {
    edit.hide();
    request.hide();
    onChanged(message);
  };

  const run = async (action: () => ReturnType<typeof voidEntry>, success: string) => {
    if (!navigator.onLine) {
      closeConfirm();
      setError({ message: NEEDS_INTERNET, conflict: false });
      return;
    }
    setWorking(true);
    const result = await action();
    setWorking(false);
    closeConfirm();
    if (result.ok) finish(success);
    else setError({ message: result.error.message, conflict: result.error.key === "version_conflict" });
  };

  const confirmVoid = () => {
    if (!row) return;
    if (reason.trim() === "") {
      setReasonError("Isi alasan menghapus.");
      return;
    }
    void run(() => voidEntry({ kind: row.kind, id: row.id, expected_version: row.version, reason: reason.trim() }), "Catatan dihapus.");
  };

  const refresh = () => {
    setError(null);
    entry.reload();
    onChanged("");
  };

  const hasActions = Boolean(rights && (rights.change || rights.request || rights.restore));
  const failure = entry.data && !entry.data.ok ? entry.data.error.message : null;

  return (
    <>
      <Dialog
        open={open}
        title="Detail Catatan"
        onClose={onClose}
        footer={
          hasActions && rights && row ? (
            <>
              {rights.change && (
                <Button variant="danger" onClick={() => setConfirm("void")}>
                  Hapus catatan
                </Button>
              )}
              {rights.restore && (
                <Button variant="secondary" onClick={() => setConfirm("restore")}>
                  Pulihkan
                </Button>
              )}
              {rights.request && <Button onClick={() => request.show(undefined)}>Ajukan Perubahan</Button>}
              {rights.change && <Button onClick={() => edit.show(undefined)}>Ubah</Button>}
            </>
          ) : undefined
        }
      >
        {entry.loading ? (
          <SkeletonList rows={4} />
        ) : failure ? (
          <Banner tone="danger" title="Catatan belum bisa dimuat" action={{ label: "Coba lagi", onClick: entry.reload }}>
            {failure}
          </Banner>
        ) : !row ? (
          <Banner tone="info" title="Catatan tidak ditemukan">
            Catatan ini tidak ada, atau Anda tidak boleh melihatnya.
          </Banner>
        ) : (
          <div className="flex flex-col gap-4">
            {error && (
              <Banner tone="danger" action={error.conflict ? { label: "Muat ulang", onClick: refresh } : undefined}>
                {error.message}
              </Banner>
            )}
            <div className="flex flex-col items-start gap-2">
              <ToneTag kind={KIND_TONE[row.kind]} />
              <Amount value={row.amount} kind={row.kind === "inflow" ? "masuk" : row.kind === "outflow" ? "keluar" : "pindah"} size="lg" showKind={false} />
            </div>
            {row.voided_at && (
              <Banner tone="warning" title="Dihapus">
                Catatan ini dihapus pada {formatDateTime(row.voided_at)}.{row.void_reason ? ` Alasan: ${row.void_reason}` : ""}
              </Banner>
            )}
            {row.has_pending_request && (
              <Banner tone="info" title="Menunggu persetujuan">
                Permintaan perubahan untuk catatan ini sedang menunggu manager.
              </Banner>
            )}
            {row.is_in_out_total && (
              <Banner tone="info">
                {`Baris ini dihitung otomatis dari pengeluaran In-Out pada ${formatDate(row.entry_date)} di ${row.account_name}. Untuk mengubahnya, ubah pengeluarannya.`}
              </Banner>
            )}
            <EntryFacts row={row} />
            {row.is_in_out_total && <InOutOutflows row={row} />}
            {rights?.manager && <EntryHistory kind={row.kind} id={row.id} version={row.version} reference={reference && withEntryItem(reference, row)} />}
          </div>
        )}
      </Dialog>

      {row && reference && edit.nonce > 0 && (
        <EditEntryDialog
          key={`edit-${edit.nonce}`}
          open={edit.open}
          row={row}
          reference={reference}
          today={today}
          onClose={edit.hide}
          onSaved={() => finish("Perubahan tersimpan.")}
          onReload={() => {
            edit.hide();
            refresh();
          }}
        />
      )}
      {row && reference && request.nonce > 0 && (
        <ChangeRequestDialog
          key={`request-${request.nonce}`}
          open={request.open}
          row={row}
          reference={reference}
          today={today}
          onClose={request.hide}
          onSent={() => finish("Permintaan terkirim. Menunggu persetujuan manager.")}
        />
      )}

      <ConfirmDialog
        open={confirm === "void" && row !== null}
        title="Hapus catatan ini?"
        confirmLabel="Hapus catatan"
        variant="danger"
        loading={working}
        loadingLabel="Menghapus…"
        onConfirm={confirmVoid}
        onDismiss={closeConfirm}
      >
        {row && (
          <div className="flex flex-col gap-3">
            <p>{DELETE_CONSEQUENCE}</p>
            <TextArea
              label="Alasan menghapus (wajib)"
              maxLength={REASON_MAX}
              value={reason}
              error={reasonError}
              onChange={(event) => {
                setReason(event.currentTarget.value);
                setReasonError(null);
              }}
            />
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "restore" && row !== null}
        title="Pulihkan catatan ini?"
        confirmLabel="Ya, pulihkan"
        loading={working}
        loadingLabel="Memulihkan…"
        onConfirm={() => row && void run(() => restoreEntry({ kind: row.kind, id: row.id, expected_version: row.version }), "Catatan dipulihkan.")}
        onDismiss={closeConfirm}
      >
        Catatan ini akan dihitung lagi di saldo dan laporan.
      </ConfirmDialog>
    </>
  );
}
