"use client";

import { Package, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ButtonLink, ConfirmDialog, DataTable, EmptyState, FormDialog, PageHeader, SkeletonList, TextField, useToast } from "@/components/ui";
import { notifyCatalogChanged } from "@/lib/catalog-sync";
import { deleteItem, listCategoriesAdmin, messageFor, saveItem, type AdminCategory, type AdminItem, type AdminSubcategory, type ApiResult } from "@/lib/api";
import { ErrorBanner, NoticeBanner, type Notice } from "../ui";
import { purchaseListHref } from "./categories-view";
import { useApi } from "../use-api";

const NAME_MAX = 60;

type Confirm = { action: "archive" | "delete"; item: AdminItem } | null;

function ItemDialog({ sub, item, onDone, onClose }: { sub: AdminSubcategory; item: AdminItem | null; onDone: (text: string) => void; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const trimmed = name.trim();
    const problem = trimmed === "" ? "Isi nama barang." : trimmed.length > NAME_MAX ? `Nama paling banyak ${NAME_MAX} huruf.` : null;
    setNameError(problem);
    if (problem) return;
    setBusy(true);
    setFailure(null);
    const result = await saveItem({
      id: item?.id,
      expected_version: item?.version,
      subcategory_id: sub.id,
      name: trimmed,
      is_active: item?.is_active ?? true,
    });
    setBusy(false);
    if (result.ok) onDone(item ? `Barang ${trimmed} diperbarui.` : `Barang ${trimmed} ditambahkan.`);
    else setFailure(messageFor(result.error.key));
  }

  return (
    <FormDialog open title={item ? `Ubah ${item.name}` : `Tambah barang di ${sub.name}`} dirty={name !== (item?.name ?? "")} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <TextField label="Nama barang" capitalizeWords value={name} maxLength={NAME_MAX} error={nameError} onChange={(event) => setName(event.target.value)} />
    </FormDialog>
  );
}

function Missing() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Barang" backHref={purchaseListHref()} />
      <EmptyState
        icon={Package}
        title="Rincian tidak ditemukan"
        description="Barang hanya ada di rincian Pembelian. Buka lagi dari Pengaturan Kategori."
        action={
          <ButtonLink href={purchaseListHref()} size="lg">
            Ke Pengaturan Kategori
          </ButtonLink>
        }
      />
    </div>
  );
}

export function ItemsView() {
  const rincianId = useSearchParams().get("rincian") ?? "";
  const list = useApi(listCategoriesAdmin, "categories");
  const [panel, setPanel] = useState<{ item: AdminItem | null } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const purchase: AdminCategory | undefined = list.data?.find((category) => category.code === "PURCHASE");
  const sub = purchase?.subcategories.find((candidate) => candidate.id === rincianId);

  if (!list.data) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="Barang" backHref={purchaseListHref(rincianId || undefined)} />
        {list.state.status === "error" ? <ErrorBanner error={list.state.error} onRetry={list.reload} /> : <SkeletonList rows={3} />}
      </div>
    );
  }
  if (!purchase || !sub) return <Missing />;

  const items = sub.items;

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

  const setActive = (item: AdminItem, active: boolean) =>
    saveItem({ id: item.id, expected_version: item.version, subcategory_id: sub.id, name: item.name, is_active: active });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Barang di ${sub.name}`}
        backHref={purchaseListHref(sub.id)}
        description={`${purchase.name} › ${sub.name}. Pilih barang saat mencatat pembelian. "Lainnya" selalu ada untuk barang yang belum ada di daftar.`}
        actions={
          <Button icon={Plus} onClick={() => setPanel({ item: null })}>
            Tambah barang
          </Button>
        }
      />
      <NoticeBanner notice={notice} />
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}

      <DataTable<AdminItem>
        caption={`Barang di ${sub.name}`}
        noun="barang"
        columns={[
          {
            id: "name",
            header: "Nama barang",
            phone: "primary",
            cell: (item) => (
              <span className="flex min-h-control flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold [overflow-wrap:anywhere]">{item.name}</span>
                {!item.is_active && <Badge>Diarsipkan</Badge>}
              </span>
            ),
          },
        ]}
        rows={items}
        rowKey={(item) => item.id}
        renderAction={(item, layout) => (
          <div className={layout === "table" ? "flex justify-end gap-2" : "flex flex-wrap justify-end gap-2!"}>
            <Button variant="ghost" onClick={() => setPanel({ item })}>
              Ubah
            </Button>
            {!item.is_system && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => (item.is_active ? setConfirm({ action: "archive", item }) : void run(() => setActive(item, true), `Barang ${item.name} aktif lagi.`))}
              >
                {item.is_active ? "Arsipkan" : "Aktifkan"}
              </Button>
            )}
            {!item.is_system && !item.in_use && (
              <Button variant="ghost" onClick={() => setConfirm({ action: "delete", item })} className="text-bahaya! hover:bg-bahaya-soft!">
                Hapus
              </Button>
            )}
          </div>
        )}
      />
      {items.some((item) => item.in_use) && <p className="text-base text-ink-soft">{messageFor("in_use")}</p>}

      {panel && <ItemDialog key={panel.item?.id ?? "new"} sub={sub} item={panel.item} onDone={done} onClose={() => setPanel(null)} />}

      <ConfirmDialog
        open={confirm?.action === "archive"}
        title={`Arsipkan ${confirm?.item.name ?? ""}?`}
        confirmLabel="Ya, arsipkan"
        loading={busy}
        onConfirm={() => confirm && void run(() => setActive(confirm.item, false), `Barang ${confirm.item.name} diarsipkan.`)}
        onDismiss={() => setConfirm(null)}
      >
        <p>{confirm?.item.name} tidak bisa dipilih lagi untuk catatan baru. Catatan lama tetap aman, dan barang ini bisa diaktifkan lagi kapan saja.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.action === "delete"}
        title={`Hapus ${confirm?.item.name ?? ""}?`}
        confirmLabel="Ya, hapus"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => confirm && void run(() => deleteItem(confirm.item.id), `Barang ${confirm.item.name} dihapus.`)}
        onDismiss={() => setConfirm(null)}
      >
        <p>Barang ini belum pernah dipakai dan akan dihapus permanen.</p>
      </ConfirmDialog>
    </div>
  );
}
