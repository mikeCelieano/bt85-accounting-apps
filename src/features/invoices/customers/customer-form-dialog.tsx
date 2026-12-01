"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { FormDialog, TextArea, TextField } from "@/components/ui";
import { getCustomer, messageFor, saveCustomer, type ApiErrorKey, type Customer } from "@/lib/api";
import { PHONE_MESSAGE, validatePhoneNumber } from "./phone";

const NAME_MAX = 120;
const TEXT_MAX = 500;

type Fields = { name: string; address: string; phone: string; note: string };
type FieldKey = keyof Fields;
type FieldErrors = Partial<Record<FieldKey, string>>;

const ORDER: FieldKey[] = ["name", "address", "phone", "note"];

const fieldsOf = (customer: Customer | null): Fields => ({
  name: customer?.name ?? "",
  address: customer?.address ?? "",
  phone: customer?.phone ?? "",
  note: customer?.note ?? "",
});

const GONE = "Customer ini sudah tidak ada. Tutup lalu muat ulang daftar customer.";

const FAILURES: Partial<Record<ApiErrorKey, string>> = {
  not_editable: GONE,
  invalid_text: "Ada isian yang terlalu panjang. Periksa nama, alamat, dan catatan.",
};

const CONFLICT = "Customer ini baru saja diubah orang lain. Data terbaru sudah dimuat, periksa lalu simpan lagi.";

function problems(fields: Fields): FieldErrors {
  const name = fields.name.trim();
  const address = fields.address.trim();
  const note = fields.note.trim();
  return {
    name: name === "" ? "Isi nama customer." : name.length > NAME_MAX ? `Nama customer paling banyak ${NAME_MAX} huruf.` : undefined,
    address: address === "" ? "Isi alamat." : address.length > TEXT_MAX ? `Alamat paling banyak ${TEXT_MAX} huruf.` : undefined,
    phone: validatePhoneNumber(fields.phone, true) ?? undefined,
    note: note.length > TEXT_MAX ? `Catatan paling banyak ${TEXT_MAX} huruf.` : undefined,
  };
}

export type CustomerFormDialogProps = {
  open: boolean;
  /** Omit or pass null to add a customer; pass one to edit it. */
  customer?: Customer | null;
  onClose: () => void;
  /** Receives the stored customer. The dialog does not close itself; the caller closes it. */
  onSaved: (customer: Customer) => void;
};

export function CustomerFormDialog({ open, customer = null, onClose, onSaved }: CustomerFormDialogProps) {
  if (!open) return null;
  return <CustomerForm key={customer?.id ?? "new"} customer={customer} onClose={onClose} onSaved={onSaved} />;
}

function CustomerForm({ customer, onClose, onSaved }: Pick<CustomerFormDialogProps, "onClose" | "onSaved"> & { customer: Customer | null }) {
  const [stored, setStored] = useState<Customer | null>(customer);
  const [fields, setFields] = useState<Fields>(() => fieldsOf(customer));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const refs = { name: nameRef, address: addressRef, phone: phoneRef, note: noteRef };

  const initial = fieldsOf(stored);
  const dirty = ORDER.some((key) => fields[key] !== initial[key]);

  const change = (key: FieldKey) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.currentTarget.value;
    setFields((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  async function reloadLatest(id: string) {
    const latest = await getCustomer(id);
    if (!latest.ok) {
      setFailure(messageFor(latest.error.key));
    } else if (latest.data) {
      setStored(latest.data);
      setFields(fieldsOf(latest.data));
      setErrors({});
      setFailure(CONFLICT);
    } else {
      setFailure(GONE);
    }
  }

  async function submit() {
    const found = problems(fields);
    setErrors(found);
    const first = ORDER.find((key) => found[key]);
    if (first) {
      refs[first].current?.focus();
      return;
    }

    setBusy(true);
    setFailure(null);
    const saved = await saveCustomer({
      id: stored?.id,
      expected_version: stored?.version,
      name: fields.name.trim(),
      address: fields.address.trim(),
      phone: fields.phone.trim(),
      note: fields.note.trim() || null,
    });

    if (saved.ok) {
      setBusy(false);
      onSaved(saved.data);
      return;
    }

    const key = saved.error.key;
    if (key === "invalid_phone") {
      setErrors({ phone: PHONE_MESSAGE });
      phoneRef.current?.focus();
    } else if (key === "version_conflict" && stored) {
      await reloadLatest(stored.id);
    } else {
      setFailure(FAILURES[key] ?? messageFor(key));
    }
    setBusy(false);
  }

  return (
    <FormDialog
      open
      title={stored ? "Ubah Customer" : "Tambah Customer"}
      dirty={dirty}
      submitting={busy}
      error={failure}
      onClose={onClose}
      onSubmit={submit}
    >
      <TextField
        ref={nameRef}
        label="Nama customer"
        capitalizeWords
        value={fields.name}
        maxLength={NAME_MAX}
        autoComplete="off"
        error={errors.name}
        onChange={change("name")}
      />
      <TextArea
        ref={addressRef}
        label="Alamat"
        value={fields.address}
        maxLength={TEXT_MAX}
        autoComplete="off"
        error={errors.address}
        onChange={change("address")}
      />
      <TextField
        ref={phoneRef}
        label="Nomor telepon"
        type="tel"
        inputMode="tel"
        value={fields.phone}
        autoComplete="off"
        hint="Contoh: 0812-3456-7890 atau (022) 123-4567."
        error={errors.phone}
        onChange={change("phone")}
      />
      <TextArea
        ref={noteRef}
        label="Catatan"
        optional
        rows={2}
        value={fields.note}
        maxLength={TEXT_MAX}
        error={errors.note}
        onChange={change("note")}
      />
    </FormDialog>
  );
}
