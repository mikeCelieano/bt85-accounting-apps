"use client";

import { CircleCheck, Plus, TriangleAlert } from "lucide-react";
import { Fragment, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  ChoiceGrid,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormDialog,
  PageHeader,
  PasswordField,
  TextArea,
  TextField,
  cn,
  useToast,
} from "@/components/ui";
import { notifyCatalogChanged } from "@/lib/catalog-sync";
import {
  createUser,
  deleteUser,
  listAccountsAdmin,
  listUsersAdmin,
  messageFor,
  resetUserPassword,
  setAccountAccess,
  setUserActive,
  updateUser,
  type AdminAccount,
  type AdminUser,
  type ApiResult,
  type UserRole,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { normalizePhone, normalizeUsername, validateEmail, validateName, validatePassword, validatePhone, validateUsername } from "@/lib/validation";
import { ErrorBanner, NoticeBanner, type Notice } from "../ui";
import { useApi } from "../use-api";
import { MySignature } from "./my-signature";

type Panel =
  | { type: "create" }
  | { type: "edit"; user: AdminUser }
  | { type: "access"; user: AdminUser }
  | { type: "password"; user: AdminUser }
  | null;

const NOTE_MAX = 500;
const ROLE_LABEL: Record<UserRole, string> = { staff: "Staf", manager: "Manager" };
const PASSWORD_HINT = "Minimal 8 karakter, berisi huruf dan angka.";

type Errors = Partial<Record<"name" | "username" | "phone" | "email" | "password" | "note", string>>;

function SignatureStatus({ present }: { present: boolean }) {
  const Icon = present ? CircleCheck : TriangleAlert;
  return (
    <span className={cn("inline-flex items-start gap-1 text-base font-semibold", present ? "text-masuk" : "text-peringatan")}>
      <Icon aria-hidden className="mt-1 size-4 shrink-0" />
      <span>{present ? "Tanda tangan: sudah ada" : "Tanda tangan: belum ada"}</span>
    </span>
  );
}

function AccountChecks({ accounts, value, onChange }: { accounts: AdminAccount[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-base font-bold text-ink">Kas yang boleh dipakai</legend>
      {accounts.length === 0 && <p className="text-base text-ink-soft">Belum ada kas. Buat kas di Pengaturan Kas, lalu atur kas untuk pengguna ini.</p>}
      {accounts.map((account) => (
        <Checkbox
          key={account.id}
          label={account.name}
          checked={value.includes(account.id)}
          onChange={(on) => onChange(on ? [...value, account.id] : value.filter((id) => id !== account.id))}
        />
      ))}
    </fieldset>
  );
}

function ProfileForm({
  user,
  accounts,
  isSelf,
  onDone,
  onClose,
}: {
  user: AdminUser | null;
  accounts: AdminAccount[];
  isSelf: boolean;
  onDone: (text: string) => void;
  onClose: () => void;
}) {
  const defaultKas = accounts.find((account) => account.is_default && account.is_active)?.id;
  const [name, setName] = useState(user?.name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [phone, setPhone] = useState(user?.phone_number ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "staff");
  const [note, setNote] = useState(user?.note ?? "");
  const [signs, setSigns] = useState(user?.signs_invoices ?? true);
  const [password, setPassword] = useState("");
  const [kas, setKas] = useState<string[]>(defaultKas ? [defaultKas] : []);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = user
    ? name !== user.name || username !== user.username || phone !== (user.phone_number ?? "") || email !== (user.email ?? "") || role !== user.role || note !== (user.note ?? "") || signs !== user.signs_invoices
    : [name, username, phone, email, note, password].some((value) => value !== "") || role !== "staff" || !signs;

  async function submit() {
    const found: Errors = {};
    const nameProblem = validateName(name);
    const userProblem = validateUsername(normalizeUsername(username));
    const phoneProblem = validatePhone(phone);
    const emailProblem = validateEmail(email);
    const passwordProblem = user ? null : validatePassword(password);
    if (nameProblem) found.name = nameProblem;
    if (userProblem) found.username = userProblem;
    if (phoneProblem) found.phone = phoneProblem;
    if (emailProblem) found.email = emailProblem;
    if (passwordProblem) found.password = passwordProblem;
    if (note.length > NOTE_MAX) found.note = `Catatan paling banyak ${NOTE_MAX} huruf.`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setFailure(null);
    const common = {
      username: normalizeUsername(username),
      name: name.trim(),
      phone_number: phone.trim() === "" ? null : normalizePhone(phone),
      email: email.trim() === "" ? null : email.trim(),
      role,
      note: note.trim() === "" ? null : note.trim(),
      ...(role === "manager" ? { signs_invoices: signs } : null),
    };
    const result: ApiResult<AdminUser> = user
      ? await updateUser({ user_id: user.user_id, expected_version: user.version, ...common })
      : await createUser({ ...common, password, account_ids: role === "staff" ? kas : [] });
    setBusy(false);
    if (result.ok) {
      onDone(user ? `Data ${common.name} diperbarui.` : `${common.name} ditambahkan. Berikan username dan password awalnya.`);
    } else {
      setFailure(result.error.message);
    }
  }

  return (
    <FormDialog open title={user ? `Ubah ${user.name}` : "Tambah pengguna"} dirty={dirty} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <TextField label="Nama" capitalizeWords value={name} error={errors.name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      <TextField
        label="Username"
        hint="Dipakai untuk masuk. Huruf kecil, angka, titik, atau garis bawah."
        value={username}
        error={errors.username}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setUsername(event.target.value)}
      />
      <TextField label="No. HP" optional inputMode="tel" value={phone} error={errors.phone} autoComplete="off" onChange={(event) => setPhone(event.target.value)} />
      <TextField label="Email" type="email" optional autoCapitalize="none" value={email} error={errors.email} autoComplete="off" onChange={(event) => setEmail(event.target.value)} />
      {isSelf ? (
        <p className="text-base text-ink-soft">Peran Anda sebagai manager tidak bisa diubah dari akun sendiri.</p>
      ) : (
        <ChoiceGrid
          legend="Peran"
          value={role}
          onChange={(value) => setRole(value as UserRole)}
          options={[
            { value: "staff", label: "Staf", description: "Mencatat dan melihat catatan kas yang diizinkan" },
            { value: "manager", label: "Manager", description: "Melihat dan mengatur semuanya" },
          ]}
        />
      )}
      {role === "manager" && (
        <Checkbox
          label="Ikut tanda tangan invoice"
          description="Matikan untuk akun yang tidak menandatangani invoice, misalnya akun master."
          checked={signs}
          onChange={setSigns}
        />
      )}
      <TextArea label="Catatan" optional value={note} error={errors.note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
      {!user && (
        <PasswordField label="Password awal" hint={PASSWORD_HINT} autoComplete="new-password" value={password} error={errors.password} onChange={(event) => setPassword(event.target.value)} />
      )}
      {!user &&
        (role === "staff" ? (
          <AccountChecks accounts={accounts.filter((account) => account.is_active)} value={kas} onChange={setKas} />
        ) : (
          <p className="text-base text-ink-soft">Manager dapat memakai semua kas.</p>
        ))}
    </FormDialog>
  );
}

function AccessForm({ user, accounts, onDone, onClose }: { user: AdminUser; accounts: AdminAccount[]; onDone: (text: string) => void; onClose: () => void }) {
  const [kas, setKas] = useState(user.account_ids);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await setAccountAccess(user.user_id, kas);
    setBusy(false);
    if (result.ok) {
      notifyCatalogChanged();
      onDone(`Kas untuk ${user.name} diperbarui.`);
    } else {
      setFailure(messageFor(result.error.key));
    }
  }

  const dirty = kas.length !== user.account_ids.length || kas.some((id) => !user.account_ids.includes(id));

  return (
    <FormDialog open title={`Atur kas ${user.name}`} dirty={dirty} submitting={busy} error={failure} onClose={onClose} onSubmit={submit}>
      <AccountChecks accounts={accounts.filter((account) => account.is_active || kas.includes(account.id))} value={kas} onChange={setKas} />
      {kas.length === 0 && <p className="text-base font-semibold text-peringatan">Tanpa kas, {user.name} belum bisa mencatat apa pun.</p>}
    </FormDialog>
  );
}

function PasswordForm({ user, onDone, onClose }: { user: AdminUser; onDone: (text: string) => void; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const problem = validatePassword(password);
    setError(problem);
    if (problem) return;
    setBusy(true);
    setFailure(null);
    const result = await resetUserPassword(user.user_id, password);
    setBusy(false);
    if (result.ok) onDone(`Password ${user.name} diatur ulang. Beri tahu password barunya.`);
    else setFailure(result.error.message);
  }

  return (
    <FormDialog
      open
      title={`Atur ulang password ${user.name}`}
      submitLabel="Atur ulang password"
      dirty={password !== ""}
      submitting={busy}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <PasswordField label="Password baru" hint={PASSWORD_HINT} autoComplete="new-password" value={password} error={error} onChange={(event) => setPassword(event.target.value)} />
    </FormDialog>
  );
}

export function UsersView() {
  const me = useMe();
  const [panel, setPanel] = useState<Panel>(null);
  const toast = useToast();
  const [deactivating, setDeactivating] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const users = useApi(listUsersAdmin, "users");
  const accounts = useApi(listAccountsAdmin, "accounts");
  const accountList = accounts.data ?? [];
  const kasName = (id: string) => accountList.find((account) => account.id === id)?.name ?? "kas yang sudah dihapus";

  function done(text: string) {
    setPanel(null);
    toast.success(text);
    users.reload();
  }

  async function toggle(user: AdminUser, active: boolean) {
    setBusy(true);
    const result = await setUserActive(user.user_id, active);
    setBusy(false);
    setDeactivating(null);
    if (result.ok) toast.success(active ? `${user.name} bisa masuk lagi.` : `${user.name} dinonaktifkan.`);
    else setNotice({ tone: "danger", text: result.error.message });
    users.reload();
  }

  async function remove(user: AdminUser) {
    setBusy(true);
    const result = await deleteUser(user.user_id, user.version);
    setBusy(false);
    setDeleting(null);
    if (result.ok) toast.success(`Akun ${user.name} dihapus.`);
    else setNotice({ tone: "danger", text: result.error.message });
    users.reload();
  }

  const mine = users.data?.find((user) => user.user_id === me.user_id);

  const kasNames = (user: AdminUser) => (user.role === "manager" ? ["Semua kas"] : user.account_ids.length === 0 ? ["Belum ada kas"] : user.account_ids.map(kasName));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Pengaturan Pengguna"
        backHref="/pengaturan/"
        description="Staf dan manager yang bisa masuk ke aplikasi."
        actions={
          <Button icon={Plus} onClick={() => setPanel({ type: "create" })}>
            Tambah pengguna
          </Button>
        }
      />
      <NoticeBanner notice={notice} />
      {users.state.status === "error" && <ErrorBanner error={users.state.error} onRetry={users.reload} />}

      <DataTable<AdminUser>
        caption="Daftar pengguna"
        tableFrom="xl"
        noun="pengguna"
        scrollHeight="max(16rem, 60dvh)"
        loading={!users.data && users.state.status === "loading"}
        columns={[
          {
            id: "name",
            header: "Nama",
            phone: "primary",
            className: "min-w-[11rem]",
            sortValue: (user) => user.name,
            cell: (user) => (
              <span className="flex flex-col">
                <span className="font-semibold">{user.name}</span>
                <span className="text-ink-soft md:whitespace-nowrap">{user.username}</span>
                {user.phone_number && <span className="tabular-nums text-ink-soft md:whitespace-nowrap">{user.phone_number}</span>}
              </span>
            ),
          },
          {
            id: "role",
            header: "Peran",
            phone: "tag",
            sortValue: (user) => user.role,
            cell: (user) => (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="whitespace-nowrap">
                  <Badge tone={user.role === "manager" ? "info" : "neutral"}>{ROLE_LABEL[user.role]}</Badge>
                </span>
                {user.role === "manager" &&
                  (user.signs_invoices ? <SignatureStatus present={user.has_signature} /> : <span className="text-base text-ink-soft">Tidak tanda tangan</span>)}
              </span>
            ),
          },
          {
            id: "status",
            header: "Status",
            phone: "tag",
            sortValue: (user) => (user.is_active ? 0 : 1),
            cell: (user) => (
              <span className="whitespace-nowrap">
                <Badge tone={user.is_active ? "success" : "danger"}>{user.is_active ? "Aktif" : "Nonaktif"}</Badge>
              </span>
            ),
          },
          {
            id: "kas",
            header: "Kas",
            phone: "secondary",
            className: "min-w-[8.5rem]",
            cell: (user) => (
              <span className="[overflow-wrap:break-word]">
                {kasNames(user).map((name, index, all) => (
                  <Fragment key={`${name}-${index}`}>
                    {index > 0 && " "}
                    <span className="md:whitespace-nowrap">
                      {name}
                      {index < all.length - 1 ? "," : ""}
                    </span>
                  </Fragment>
                ))}
              </span>
            ),
          },
        ]}
        rows={users.data ?? []}
        rowKey={(user) => user.user_id}
        renderAction={(user, layout) => (
          <div className={layout === "table" ? "flex w-[21rem] flex-wrap justify-end gap-2" : "flex flex-wrap justify-end gap-2!"}>
            <Button variant="ghost" onClick={() => setPanel({ type: "edit", user })}>
              Ubah
            </Button>
            {user.role === "staff" && (
              <Button variant="ghost" onClick={() => setPanel({ type: "access", user })}>
                Atur kas
              </Button>
            )}
            <Button variant="ghost" onClick={() => setPanel({ type: "password", user })}>
              Atur ulang password
            </Button>
            {user.is_active && user.user_id !== me.user_id && (
              <Button variant="ghost" onClick={() => setDeactivating(user)}>
                Nonaktifkan
              </Button>
            )}
            {!user.is_active && (
              <Button variant="ghost" loading={busy} loadingLabel="Memproses…" onClick={() => toggle(user, true)}>
                Aktifkan
              </Button>
            )}
            {!user.is_active && (
              <Button variant="ghost" onClick={() => setDeleting(user)} className="text-bahaya! hover:bg-bahaya-soft!">
                Hapus akun
              </Button>
            )}
          </div>
        )}
        empty={<EmptyState title="Belum ada pengguna" />}
      />
      <p className="text-base text-ink-soft">{messageFor("self_change")}</p>
      {mine?.role === "manager" && mine.signs_invoices && <MySignature userId={mine.user_id} hasSignature={mine.has_signature} onChanged={users.reload} />}

      {panel?.type === "create" && <ProfileForm key="create" user={null} accounts={accountList} isSelf={false} onDone={done} onClose={() => setPanel(null)} />}
      {panel?.type === "edit" && <ProfileForm key={panel.user.user_id} user={panel.user} accounts={accountList} isSelf={panel.user.user_id === me.user_id} onDone={done} onClose={() => setPanel(null)} />}
      {panel?.type === "access" && <AccessForm key={panel.user.user_id} user={panel.user} accounts={accountList} onDone={done} onClose={() => setPanel(null)} />}
      {panel?.type === "password" && <PasswordForm key={panel.user.user_id} user={panel.user} onDone={done} onClose={() => setPanel(null)} />}

      <ConfirmDialog
        open={deactivating !== null}
        title={`Nonaktifkan ${deactivating?.name ?? ""}?`}
        confirmLabel="Ya, nonaktifkan"
        variant="danger"
        loading={busy}
        loadingLabel="Memproses…"
        onConfirm={() => deactivating && toggle(deactivating, false)}
        onDismiss={() => setDeactivating(null)}
      >
        <p>
          {deactivating?.name} tidak akan bisa masuk lagi sampai diaktifkan kembali. Catatannya tetap tersimpan.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Hapus akun ${deleting?.name ?? ""}?`}
        confirmLabel="Hapus akun"
        dismissLabel="Batal"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={() => deleting && remove(deleting)}
        onDismiss={() => setDeleting(null)}
      >
        <p>
          {deleting?.name} tidak bisa login lagi dan akunnya hilang dari daftar. Catatan yang pernah dibuat tetap tersimpan atas namanya. Tindakan ini tidak bisa
          dibatalkan.
        </p>
      </ConfirmDialog>
    </div>
  );
}
