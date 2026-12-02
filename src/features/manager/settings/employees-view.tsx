"use client";

import { IdCard, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Combobox, ConfirmDialog, DataTable, EmptyState, FormDialog, PageHeader, TextArea, TextField, useToast } from "@/components/ui";
import { notifyCatalogChanged } from "@/lib/catalog-sync";
import { deleteEmployee, listEmployeesAdmin, listUsersAdmin, messageFor, saveEmployee, type AdminEmployee, type AdminUser, type ApiResult } from "@/lib/api";
import { ErrorBanner, NoticeBanner, type Notice } from "../ui";
import { useApi } from "../use-api";

type Panel = { mode: "create" } | { mode: "edit"; employee: AdminEmployee } | null;

const NAME_MAX = 100;
const NOTE_MAX = 500;
const NO_ACCOUNT = "none";

function EmployeeDialog({
  employee,
  users,
  taken,
  onDone,
  onClose,
}: {
  employee: AdminEmployee | null;
  users: AdminUser[];
  taken: Set<string>;
  onDone: (text: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(employee?.name ?? "");
  const [profileId, setProfileId] = useState(employee?.profile_id ?? NO_ACCOUNT);
  const [note, setNote] = useState(employee?.note ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = name !== (employee?.name ?? "") || profileId !== (employee?.profile_id ?? NO_ACCOUNT) || note !== (employee?.note ?? "");

  const options = [
    { value: NO_ACCOUNT, label: "Tidak ada" },
    ...users
      .filter((user) => (user.is_active && !taken.has(user.user_id)) || user.user_id === employee?.profile_id)
      .map((user) => ({ value: user.user_id, label: `${user.name} (${user.username})` })),
  ];

  async function submit() {
    const trimmed = name.trim();
    const problem = trimmed === "" ? "Isi nama karyawan." : trimmed.length > NAME_MAX ? `Nama paling banyak ${NAME_MAX} huruf.` : null;
    setNameError(problem);
    if (problem) return;

    setBusy(true);
    setFailure(null);
    const saved = await saveEmployee({
      id: employee?.id,
      expected_version: employee?.version,
      name: trimmed,
      note: note.trim() === "" ? null : note.trim(),
      profile_id: profileId === NO_ACCOUNT ? null : profileId,
      is_active: employee?.is_active ?? true,
    });
    setBusy(false);
    if (!saved.ok) {
      setFailure(messageFor(saved.error.key));
      return;
    }
    onDone(employee ? `${trimmed} diperbarui.` : `${trimmed} ditambahkan.`);
  }

  return (
    <FormDialog open title={employee ? `Ubah ${employee.name}` : "Tambah karyawan"} dirty={dirty} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <TextField label="Nama" capitalizeWords value={name} maxLength={NAME_MAX} error={nameError} onChange={(event) => setName(event.target.value)} />
      <Combobox label="Terhubung ke akun (opsional)" value={profileId} options={options} onChange={setProfileId} disabled={busy} />
      <TextArea label="Catatan" optional maxLength={NOTE_MAX} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
    </FormDialog>
  );
}

export function EmployeesView() {
  const [panel, setPanel] = useState<Panel>(null);
  const [removing, setRemoving] = useState<AdminEmployee | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const list = useApi(listEmployeesAdmin, "employees");
  const users = useApi(listUsersAdmin, "employee-users");
  const employees = list.data ?? [];
  const empty = list.data !== undefined && employees.length === 0;
  const taken = new Set(employees.flatMap((item) => (item.profile_id && item.id !== (panel?.mode === "edit" ? panel.employee.id : "") ? [item.profile_id] : [])));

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
    setRemoving(null);
    if (result.ok) {
      setNotice(null);
      toast.success(success);
      notifyCatalogChanged();
    } else {
      setNotice({ tone: "danger", text: messageFor(result.error.key) });
    }
    list.reload();
  }

  const setActive = (employee: AdminEmployee, active: boolean) =>
    saveEmployee({
      id: employee.id,
      expected_version: employee.version,
      name: employee.name,
      note: employee.note,
      profile_id: employee.profile_id,
      is_active: active,
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Pengaturan Karyawan"
        backHref="/pengaturan/"
        description="Daftar karyawan untuk mencatat pengeluaran per orang, misalnya uang makan."
        actions={
          empty ? undefined : (
            <Button icon={Plus} onClick={() => setPanel({ mode: "create" })}>
              Tambah karyawan
            </Button>
          )
        }
      />
      <NoticeBanner notice={notice} />
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}

      <DataTable<AdminEmployee>
        caption="Daftar karyawan"
        noun="karyawan"
        loading={!list.data && list.state.status === "loading"}
        columns={[
          {
            id: "name",
            header: "Nama",
            phone: "primary",
            sortValue: (employee) => employee.name,
            cell: (employee) => (
              <span className="flex flex-col">
                <span className="font-semibold">{employee.name}</span>
                {employee.note && <span className="text-ink-soft [overflow-wrap:anywhere]">{employee.note}</span>}
              </span>
            ),
          },
          {
            id: "account",
            header: "Akun",
            phone: "secondary",
            cell: (employee) => <span className="md:whitespace-nowrap">{employee.profile_username ?? "–"}</span>,
          },
          {
            id: "status",
            header: "Status",
            phone: "tag",
            sortValue: (employee) => (employee.is_active ? 0 : 1),
            cell: (employee) => <Badge tone={employee.is_active ? "success" : "neutral"}>{employee.is_active ? "Aktif" : "Nonaktif"}</Badge>,
          },
        ]}
        rows={employees}
        rowKey={(employee) => employee.id}
        renderAction={(employee, layout) => (
          <div className={layout === "table" ? "flex justify-end gap-2" : "flex flex-wrap justify-end gap-2!"}>
            <Button variant="ghost" onClick={() => setPanel({ mode: "edit", employee })}>
              Ubah
            </Button>
            {employee.is_active ? (
              <Button variant="ghost" disabled={busy} onClick={() => run(() => setActive(employee, false), `${employee.name} dinonaktifkan.`)}>
                Nonaktifkan
              </Button>
            ) : (
              <Button variant="ghost" disabled={busy} onClick={() => run(() => setActive(employee, true), `${employee.name} aktif lagi.`)}>
                Aktifkan
              </Button>
            )}
            {!employee.in_use && (
              <Button variant="ghost" onClick={() => setRemoving(employee)} className="text-bahaya! hover:bg-bahaya-soft!">
                Hapus
              </Button>
            )}
          </div>
        )}
        empty={
          <EmptyState
            icon={IdCard}
            title="Belum ada karyawan"
            description="Tambahkan karyawan untuk mencatat pengeluaran per orang, misalnya uang makan."
            action={
              <Button icon={Plus} size="lg" onClick={() => setPanel({ mode: "create" })}>
                Tambah karyawan
              </Button>
            }
          />
        }
      />
      {employees.some((employee) => employee.in_use) && (
        <p className="text-base text-ink-soft">Karyawan yang sudah ada di catatan tidak bisa dihapus. Nonaktifkan saja, dan namanya tetap tampil di catatan lama.</p>
      )}

      {panel && (
        <EmployeeDialog
          key={panel.mode === "edit" ? panel.employee.id : "new"}
          employee={panel.mode === "edit" ? panel.employee : null}
          users={users.data ?? []}
          taken={taken}
          onDone={done}
          onClose={() => setPanel(null)}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        title={`Hapus ${removing?.name ?? ""}?`}
        confirmLabel="Ya, hapus karyawan"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => removing && run(() => deleteEmployee(removing.id), `${removing.name} dihapus.`)}
        onDismiss={() => setRemoving(null)}
      >
        <p>Karyawan ini belum dipakai di catatan. Setelah dihapus, tidak bisa dikembalikan.</p>
      </ConfirmDialog>
    </div>
  );
}
