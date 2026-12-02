"use client";

import { Plus, Wallet } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, FormDialog, MoneyInput, PageHeader, TextField, useToast } from "@/components/ui";
import { notifyCatalogChanged } from "@/lib/catalog-sync";
import {
  deleteAccount,
  listAccountsAdmin,
  messageFor,
  saveAccount,
  setDefaultAccount,
  type AdminAccount,
  type ApiResult,
} from "@/lib/api";
import { formatIDR } from "@/lib/format";
import { ErrorBanner, NoticeBanner, type Notice } from "../ui";
import { useApi } from "../use-api";

type Panel = { mode: "create" } | { mode: "edit"; account: AdminAccount } | null;
type Confirm = { kind: "archive" | "delete"; account: AdminAccount } | null;

const NAME_MAX = 60;

function AccountDialog({
  panel,
  first,
  onDone,
  onClose,
}: {
  panel: NonNullable<Panel>;
  first: boolean;
  onDone: (text: string) => void;
  onClose: () => void;
}) {
  const account = panel.mode === "edit" ? panel.account : null;
  const [name, setName] = useState(account?.name ?? "");
  const [opening, setOpening] = useState<number | null>(account?.opening_balance ?? 0);
  const [makeDefault, setMakeDefault] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [openingError, setOpeningError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = name !== (account?.name ?? "") || opening !== (account?.opening_balance ?? 0) || makeDefault;

  async function submit() {
    const trimmed = name.trim();
    const nameProblem = trimmed === "" ? "Isi nama kas." : trimmed.length > NAME_MAX ? `Nama kas paling banyak ${NAME_MAX} huruf.` : null;
    const openingProblem = opening === null ? "Isi saldo awal. Isi 0 bila kas masih kosong." : null;
    setNameError(nameProblem);
    setOpeningError(openingProblem);
    if (nameProblem || openingProblem || opening === null) return;

    setBusy(true);
    setFailure(null);
    const saved: ApiResult<{ id: string }> = await saveAccount({
      id: account?.id,
      expected_version: account?.version,
      name: trimmed,
      opening_balance: opening,
      is_active: account?.is_active ?? true,
    });
    if (saved.ok && makeDefault) {
      const promoted = await setDefaultAccount(saved.data.id);
      if (!promoted.ok) {
        notifyCatalogChanged();
        setBusy(false);
        setFailure(messageFor(promoted.error.key));
        return;
      }
    }
    setBusy(false);
    if (!saved.ok) {
      setFailure(messageFor(saved.error.key));
      return;
    }
    onDone(account ? `${trimmed} diperbarui.` : `${trimmed} ditambahkan.`);
  }

  return (
    <FormDialog open title={account ? `Ubah ${account.name}` : "Tambah kas"} dirty={dirty} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <TextField label="Nama kas" capitalizeWords value={name} maxLength={NAME_MAX} error={nameError} onChange={(event) => setName(event.target.value)} />
      <MoneyInput label="Saldo awal" value={opening} error={openingError} onChange={setOpening} hint="Uang yang sudah ada di kas ini sebelum dicatat di aplikasi." />
      {(account ? !account.is_default && account.is_active : !first) && (
        <Checkbox label="Jadikan kas utama" description="Kas utama terpilih lebih dulu saat mencatat." checked={makeDefault} onChange={setMakeDefault} />
      )}
    </FormDialog>
  );
}

export function AccountsView() {
  const [panel, setPanel] = useState<Panel>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const toast = useToast();
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const list = useApi(listAccountsAdmin, "accounts");
  const accounts = list.data ?? [];
  const noKas = list.data !== undefined && accounts.length === 0;

  function done(text: string) {
    setPanel(null);
    setNotice(null);
    toast.success(text);
    notifyCatalogChanged();
    list.reload();
  }

  async function run(action: () => Promise<ApiResult<unknown>>, success: string) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    setConfirm(null);
    if (result.ok) {
      setNotice(null);
      toast.success(success);
      notifyCatalogChanged();
    } else {
      setNotice({ tone: "danger", text: messageFor(result.error.key) });
    }
    list.reload();
  }

  const archive = (account: AdminAccount, active: boolean) =>
    saveAccount({
      id: account.id,
      expected_version: account.version,
      name: account.name,
      opening_balance: account.opening_balance,
      is_active: active,
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Pengaturan Kas"
        backHref="/pengaturan/"
        description="Tempat uang Anda: kotak tunai, rekening bank, dan sebagainya."
        actions={
          noKas ? undefined : (
            <Button icon={Plus} onClick={() => setPanel({ mode: "create" })}>
              Tambah kas
            </Button>
          )
        }
      />
      <NoticeBanner notice={notice} />
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}

      <DataTable<AdminAccount>
        caption="Daftar kas"
        noun="kas"
        loading={!list.data && list.state.status === "loading"}
        columns={[
          {
            id: "name",
            header: "Kas",
            phone: "primary",
            cell: (account) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{account.name}</span>
                {account.is_default && <Badge tone="info">Kas utama</Badge>}
                {!account.is_active && <Badge>Diarsipkan</Badge>}
              </span>
            ),
          },
          { id: "balance", header: "Saldo", numeric: true, phone: "amount", cell: (account) => formatIDR(account.balance) },
        ]}
        rows={accounts}
        rowKey={(account) => account.id}
        renderAction={(account, layout) => (
          <div className={layout === "table" ? "flex justify-end gap-2" : "flex flex-wrap justify-end gap-2!"}>
            <Button variant="ghost" onClick={() => setPanel({ mode: "edit", account })}>
              Ubah
            </Button>
            {!account.is_default && account.is_active && (
              <Button variant="ghost" onClick={() => run(() => setDefaultAccount(account.id), `${account.name} sekarang kas utama.`)}>
                Jadikan kas utama
              </Button>
            )}
            {account.is_active && !account.is_default && (
              <Button variant="ghost" onClick={() => setConfirm({ kind: "archive", account })}>
                Arsipkan
              </Button>
            )}
            {!account.is_active && (
              <Button variant="ghost" onClick={() => run(() => archive(account, true), `${account.name} aktif lagi.`)}>
                Aktifkan
              </Button>
            )}
            {(!account.is_default || accounts.length === 1) && !account.in_use && (
              <Button variant="ghost" onClick={() => setConfirm({ kind: "delete", account })}>
                Hapus
              </Button>
            )}
          </div>
        )}
        empty={
          <EmptyState
            icon={Wallet}
            title="Belum ada kas"
            description="Buat kas pertama supaya bisa mulai mencatat pemasukan, pengeluaran, dan transfer."
            action={
              <Button icon={Plus} size="lg" onClick={() => setPanel({ mode: "create" })}>
                Buat kas
              </Button>
            }
          />
        }
      />
      {accounts.length > 1 && (
        <p className="text-base text-ink-soft">Kas utama tidak bisa diarsipkan atau dihapus. Kas yang sudah dipakai hanya bisa diarsipkan.</p>
      )}

      {panel && <AccountDialog key={panel.mode === "edit" ? panel.account.id : "new"} panel={panel} first={noKas} onDone={done} onClose={() => setPanel(null)} />}

      <ConfirmDialog
        open={confirm?.kind === "archive"}
        title={`Arsipkan ${confirm?.account.name ?? ""}?`}
        confirmLabel="Ya, arsipkan"
        loading={busy}
        onConfirm={() => confirm && run(() => archive(confirm.account, false), `${confirm.account.name} diarsipkan.`)}
        onDismiss={() => setConfirm(null)}
      >
        <p>Kas ini tidak muncul lagi di pilihan kas. Catatan lama dan saldonya tetap tersimpan, dan bisa diaktifkan kembali.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.kind === "delete"}
        title={`Hapus ${confirm?.account.name ?? ""}?`}
        confirmLabel="Ya, hapus kas"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => confirm && run(() => deleteAccount(confirm.account.id), `${confirm.account.name} dihapus.`)}
        onDismiss={() => setConfirm(null)}
      >
        <p>Kas ini belum pernah dipakai di catatan. Setelah dihapus, kas tidak bisa dikembalikan.</p>
      </ConfirmDialog>
    </div>
  );
}
