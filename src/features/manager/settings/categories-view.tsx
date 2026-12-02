"use client";

import { Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Badge, Button, ButtonLink, Checkbox, ChoiceGrid, ConfirmDialog, EmptyState, FormDialog, PageHeader, SegmentedControl, SkeletonList, TextField, useToast } from "@/components/ui";
import { notifyCatalogChanged } from "@/lib/catalog-sync";
import {
  deleteCategory,
  deleteSubcategory,
  listCategoriesAdmin,
  messageFor,
  saveCategory,
  saveSubcategory,
  type AdminCategory,
  type AdminSubcategory,
  type ApiResult,
  type CategoryKind,
  type ReportGroup,
} from "@/lib/api";
import { ErrorBanner, NoticeBanner, Section, type Notice } from "../ui";
import { useApi } from "../use-api";

const NAME_MAX = 60;
const ITEMS_SHOWN = 8;
const CATEGORIES_PATH = "/pengaturan/kategori/";
const OUTFLOW_PARAM = "pengeluaran";
const ANCHOR_PREFIX = "rincian-";

/** Where "Kembali" from the barang page lands: the Pengeluaran tab, at the rincian that was open. */
export function purchaseListHref(rincianId?: string): string {
  return `${CATEGORIES_PATH}?jenis=${OUTFLOW_PARAM}${rincianId ? `#${ANCHOR_PREFIX}${rincianId}` : ""}`;
}

const GROUP_LABEL: Record<ReportGroup, string> = {
  revenue: "Pendapatan",
  other_income: "Pemasukan lain",
  cogs: "HPP (pembelian barang)",
  opex: "Biaya operasional",
  other_expense: "Pengeluaran lain",
};

const GROUPS: Record<CategoryKind, ReportGroup[]> = {
  inflow: ["revenue", "other_income"],
  outflow: ["cogs", "opex", "other_expense"],
};

type Panel =
  | { type: "category"; kind: CategoryKind; category: AdminCategory | null }
  | { type: "sub"; category: AdminCategory; sub: AdminSubcategory | null }
  | null;
type Confirm =
  | { type: "category"; action: "archive" | "delete"; category: AdminCategory }
  | { type: "sub"; action: "archive" | "delete"; category: AdminCategory; sub: AdminSubcategory }
  | null;

const isSales = (category: AdminCategory) => category.code === "SALES_TO";

function itemsLine(sub: AdminSubcategory): string {
  const names = sub.items.filter((item) => item.is_active).map((item) => item.name);
  const shown = names.slice(0, ITEMS_SHOWN).join(", ");
  return names.length > ITEMS_SHOWN ? `Barang: ${shown}, dan ${names.length - ITEMS_SHOWN} lagi` : `Barang: ${shown}`;
}

function CategoryForm({ panel, onDone, onClose }: { panel: Extract<Panel, { type: "category" }>; onDone: (text: string) => void; onClose: () => void }) {
  const { category, kind } = panel;
  const [name, setName] = useState(category?.name ?? "");
  const [group, setGroup] = useState<ReportGroup>(category?.report_group ?? GROUPS[kind][0]);
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = name !== (category?.name ?? "") || group !== (category?.report_group ?? GROUPS[kind][0]);

  async function submit() {
    const trimmed = name.trim();
    const problem = trimmed === "" ? "Isi nama kategori." : trimmed.length > NAME_MAX ? `Nama paling banyak ${NAME_MAX} huruf.` : null;
    setNameError(problem);
    if (problem) return;
    setBusy(true);
    setFailure(null);
    const result = await saveCategory({
      id: category?.id,
      expected_version: category?.version,
      kind,
      name: trimmed,
      report_group: category?.is_system ? undefined : group,
      is_active: category?.is_active ?? true,
    });
    setBusy(false);
    if (result.ok) onDone(category ? `${trimmed} diperbarui.` : `Kategori ${trimmed} ditambahkan.`);
    else setFailure(messageFor(result.error.key));
  }

  return (
    <FormDialog open title={category ? `Ubah ${category.name}` : "Tambah kategori"} dirty={dirty} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <TextField label="Nama" capitalizeWords value={name} maxLength={NAME_MAX} error={nameError} onChange={(event) => setName(event.target.value)} />
      {category?.is_system ? (
        <p className="text-base text-ink-soft">Masuk laporan sebagai {GROUP_LABEL[category.report_group]}. Kategori wajib hanya bisa diganti namanya.</p>
      ) : (
        <ChoiceGrid
          legend="Masuk laporan sebagai"
          value={group}
          onChange={(value) => setGroup(value as ReportGroup)}
          options={GROUPS[kind].map((value) => ({ value, label: GROUP_LABEL[value] }))}
        />
      )}
    </FormDialog>
  );
}

function SubForm({ panel, onDone, onClose }: { panel: Extract<Panel, { type: "sub" }>; onDone: (text: string) => void; onClose: () => void }) {
  const { category, sub } = panel;
  const sales = isSales(category);
  const noun = sales ? "sales" : category.code === "PURCHASE" ? "subkategori" : "rincian";
  const [name, setName] = useState(sub?.name ?? "");
  const [perEmployee, setPerEmployee] = useState(sub?.per_employee ?? false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const askEmployee = category.kind === "outflow" && !sub?.is_system;

  async function submit() {
    const trimmed = name.trim();
    const problem = trimmed === "" ? `Isi nama ${noun}.` : trimmed.length > NAME_MAX ? `Nama paling banyak ${NAME_MAX} huruf.` : null;
    setNameError(problem);
    if (problem) return;
    setBusy(true);
    setFailure(null);
    const result = await saveSubcategory({
      id: sub?.id,
      expected_version: sub?.version,
      category_id: category.id,
      name: trimmed,
      is_active: sub?.is_active ?? true,
      per_employee: askEmployee ? perEmployee : undefined,
    });
    setBusy(false);
    if (result.ok) onDone(sub ? `${trimmed} diperbarui.` : `${trimmed} ditambahkan.`);
    else setFailure(messageFor(result.error.key));
  }

  const title = sub ? `Ubah ${sub.name}` : sales ? "Tambah sales" : `Tambah ${noun} di ${category.name}`;
  return (
    <FormDialog
      open
      title={title}
      dirty={name !== (sub?.name ?? "") || perEmployee !== (sub?.per_employee ?? false)}
      submitting={busy}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <TextField label={`Nama ${noun}`} capitalizeWords value={name} maxLength={NAME_MAX} error={nameError} onChange={(event) => setName(event.target.value)} />
      {askEmployee && (
        <Checkbox
          label="Pengeluaran per karyawan"
          description="Saat mencatat, wajib pilih karyawan (contoh: uang makan)."
          checked={perEmployee}
          disabled={busy}
          onChange={setPerEmployee}
        />
      )}
    </FormDialog>
  );
}

function SubList({
  category,
  onEdit,
  onToggle,
  onDelete,
}: {
  category: AdminCategory;
  onEdit: (sub: AdminSubcategory) => void;
  onToggle: (sub: AdminSubcategory) => void;
  onDelete: (sub: AdminSubcategory) => void;
}) {
  const sales = isSales(category);
  const purchase = category.code === "PURCHASE";
  if (category.subcategories.length === 0) return <p className="text-base text-ink-soft">Belum ada {sales ? "sales" : purchase ? "subkategori" : "rincian"}.</p>;
  return (
    <ul aria-label={`${sales ? "Daftar sales" : purchase ? "Subkategori" : "Rincian"} ${category.name}`} className="flex flex-col divide-y divide-line border-y border-line">
      {category.subcategories.map((sub) => (
        <li
          key={sub.id}
          id={purchase ? `${ANCHOR_PREFIX}${sub.id}` : undefined}
          tabIndex={purchase ? -1 : undefined}
          className="flex min-h-target scroll-mt-2 flex-wrap items-center justify-between gap-x-3 py-0.5"
        >
          <span className="flex min-w-0 flex-col py-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold [overflow-wrap:anywhere]">{sub.name}</span>
              {sub.per_employee && <Badge>Per karyawan</Badge>}
              {!sub.is_active && <Badge>Diarsipkan</Badge>}
            </span>
            {purchase && <span className="text-base text-ink-soft [overflow-wrap:anywhere]">{itemsLine(sub)}</span>}
          </span>
          {sub.code !== "IN_OUT" && (
            <span className="ml-auto flex flex-wrap justify-end gap-x-2">
              {purchase && (
                <ButtonLink href={`${CATEGORIES_PATH}barang/?rincian=${encodeURIComponent(sub.id)}`} variant="ghost" size="sm">
                  Atur barang
                </ButtonLink>
              )}
              <Button variant="ghost" size="sm" onClick={() => onEdit(sub)}>
                Ubah
              </Button>
              {sub.code !== "OTHERS" && (
                <Button variant="ghost" size="sm" onClick={() => onToggle(sub)}>
                  {sub.is_active ? "Arsipkan" : "Aktifkan"}
                </Button>
              )}
              {sub.code !== "OTHERS" && !sub.in_use && (
                <Button variant="ghost" size="sm" onClick={() => onDelete(sub)}>
                  Hapus
                </Button>
              )}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CategoriesView() {
  return (
    <Suspense>
      <CategoriesContent />
    </Suspense>
  );
}

function CategoriesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [kind, setKind] = useState<CategoryKind>(() => (params.get("jenis") === OUTFLOW_PARAM ? "outflow" : "inflow"));
  const [panel, setPanel] = useState<Panel>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const toast = useToast();
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const list = useApi(listCategoriesAdmin, "categories");
  const categories = (list.data ?? []).filter((category) => category.kind === kind);

  // The lists arrive after the page opens, so a link to one rincian scrolls to it once they are there.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || !list.data) return;
    arrived.current = true;
    const id = window.location.hash.slice(1);
    const row = id.startsWith(ANCHOR_PREFIX) ? document.getElementById(id) : null;
    if (!row) return;
    row.scrollIntoView({ block: "start" });
    row.focus({ preventScroll: true });
  }, [list.data]);

  function changeKind(next: CategoryKind) {
    setKind(next);
    setPanel(null);
    router.replace(next === "outflow" ? `${CATEGORIES_PATH}?jenis=${OUTFLOW_PARAM}` : CATEGORIES_PATH, { scroll: false });
  }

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

  const toggleCategory = (category: AdminCategory) =>
    saveCategory({ id: category.id, expected_version: category.version, kind: category.kind, name: category.name, report_group: category.report_group, is_active: !category.is_active });
  const toggleSub = (category: AdminCategory, sub: AdminSubcategory) =>
    saveSubcategory({ id: sub.id, expected_version: sub.version, category_id: category.id, name: sub.name, is_active: !sub.is_active });

  const confirmName = confirm ? (confirm.type === "category" ? confirm.category.name : confirm.sub.name) : "";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Pengaturan Kategori"
        backHref="/pengaturan/"
        description="Kategori dan rincian dipakai untuk mengelompokkan catatan dan menyusun laporan."
        actions={
          <Button icon={Plus} onClick={() => setPanel({ type: "category", kind, category: null })}>
            Tambah kategori
          </Button>
        }
      />
      <SegmentedControl
        legend="Jenis kategori"
        value={kind}
        onChange={changeKind}
        options={[
          { value: "inflow", label: "Pemasukan" },
          { value: "outflow", label: "Pengeluaran" },
        ]}
      />
      <NoticeBanner notice={notice} />
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}
      {!list.data && list.state.status === "loading" && <SkeletonList rows={3} />}
      {list.data && categories.length === 0 && <EmptyState title="Belum ada kategori" description="Tambahkan kategori pertama." />}

      <ul className="flex flex-col gap-4">
        {categories.map((category) => {
          const sales = isSales(category);
          return (
            <li key={category.id}>
              <Section
                title={category.name}
                description={`Masuk laporan sebagai: ${GROUP_LABEL[category.report_group]}`}
                actions={
                  <div className="flex flex-wrap items-center justify-end gap-x-2">
                    {!category.is_active && <Badge>Diarsipkan</Badge>}
                    <Button variant="ghost" size="sm" onClick={() => setPanel({ type: "category", kind, category })}>
                      Ubah
                    </Button>
                    {!category.is_system && (
                      <Button variant="ghost" size="sm" onClick={() => (category.is_active ? setConfirm({ type: "category", action: "archive", category }) : void run(() => toggleCategory(category), `${category.name} aktif lagi.`))}>
                        {category.is_active ? "Arsipkan" : "Aktifkan"}
                      </Button>
                    )}
                    {!category.is_system && !category.in_use && (
                      <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "category", action: "delete", category })}>
                        Hapus
                      </Button>
                    )}
                  </div>
                }
              >
                <div className="flex flex-col gap-3">
                  <SubList
                    category={category}
                    onEdit={(sub) => setPanel({ type: "sub", category, sub })}
                    onToggle={(sub) => (sub.is_active ? setConfirm({ type: "sub", action: "archive", category, sub }) : void run(() => toggleSub(category, sub), `${sub.name} aktif lagi.`))}
                    onDelete={(sub) => setConfirm({ type: "sub", action: "delete", category, sub })}
                  />
                  {(category.in_use || category.subcategories.some((sub) => sub.in_use)) && <p className="text-base text-ink-soft">{messageFor("in_use")}</p>}
                  <Button variant="secondary" icon={Plus} onClick={() => setPanel({ type: "sub", category, sub: null })} className="self-start">
                    {sales ? "Tambah sales" : category.code === "PURCHASE" ? "Tambah subkategori" : "Tambah rincian"}
                  </Button>
                </div>
              </Section>
            </li>
          );
        })}
      </ul>

      {panel?.type === "category" && <CategoryForm key={panel.category?.id ?? "new"} panel={panel} onDone={done} onClose={() => setPanel(null)} />}
      {panel?.type === "sub" && <SubForm key={panel.sub?.id ?? `new-${panel.category.id}`} panel={panel} onDone={done} onClose={() => setPanel(null)} />}

      <ConfirmDialog
        open={confirm?.action === "archive"}
        title={`Arsipkan ${confirmName}?`}
        confirmLabel="Ya, arsipkan"
        loading={busy}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.type === "category") void run(() => toggleCategory(confirm.category), `${confirm.category.name} diarsipkan.`);
          else void run(() => toggleSub(confirm.category, confirm.sub), `${confirm.sub.name} diarsipkan.`);
        }}
        onDismiss={() => setConfirm(null)}
      >
        <p>Tidak muncul lagi di pilihan saat mencatat. Catatan lama tetap tersimpan, dan bisa diaktifkan kembali.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.action === "delete"}
        title={`Hapus ${confirmName}?`}
        confirmLabel="Ya, hapus"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.type === "category") void run(() => deleteCategory(confirm.category.id), `${confirm.category.name} dihapus.`);
          else void run(() => deleteSubcategory(confirm.sub.id), `${confirm.sub.name} dihapus.`);
        }}
        onDismiss={() => setConfirm(null)}
      >
        <p>Belum pernah dipakai di catatan. Setelah dihapus tidak bisa dikembalikan.</p>
      </ConfirmDialog>
    </div>
  );
}
