"use client";

import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Banner, Button, cn, FieldError, FileButton, TextArea, TextField, useToast } from "@/components/ui";
import { getInvoiceSettings, messageFor, saveCompanyProfile, type ApiErrorKey, type CompanyProfile } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { validateEmail } from "@/lib/validation";
import { useDirtyForm } from "@/features/pwa/dirty-forms";
import { Section } from "@/features/manager/ui";
import { PHONE_MESSAGE, validatePhoneNumber } from "../customers/phone";
import { ImageError, IMAGE_ACCEPT, LOGO_MAX_SIDE, encodeLogo, loadFitted, yieldToPaint } from "./image-tools";

const NAME_MAX = 120;
const ADDRESS_MAX = 500;

type Fields = { name: string; address: string; phone: string; email: string };
type FieldKey = keyof Fields;
type FieldErrors = Partial<Record<FieldKey, string>>;

const ORDER: FieldKey[] = ["name", "address", "phone", "email"];

const fieldsOf = (company: CompanyProfile | null): Fields => ({
  name: company?.name ?? "",
  address: company?.address ?? "",
  phone: company?.phone ?? "",
  email: company?.email ?? "",
});

const FAILURES: Partial<Record<ApiErrorKey, string>> = {
  invalid_text: "Ada isian atau logo yang tidak valid. Periksa lagi.",
};

const EMAIL_MESSAGE = "Alamat email belum benar. Contoh: nama@contoh.com.";

const CONFLICT = "Profil perusahaan baru saja diubah orang lain. Data terbaru sudah dimuat. Kalau masih perlu, ubah lagi lalu simpan.";

function problems(fields: Fields): FieldErrors {
  const name = fields.name.trim();
  const address = fields.address.trim();
  return {
    name: name === "" ? "Isi nama perusahaan." : name.length > NAME_MAX ? `Nama perusahaan paling banyak ${NAME_MAX} huruf.` : undefined,
    address: address === "" ? "Isi alamat perusahaan." : address.length > ADDRESS_MAX ? `Alamat paling banyak ${ADDRESS_MAX} huruf.` : undefined,
    phone: validatePhoneNumber(fields.phone, false) ?? undefined,
    email: validateEmail(fields.email) ?? undefined,
  };
}

export function CompanySection({ company }: { company: CompanyProfile | null }) {
  const { refresh } = useSession();
  const [stored, setStored] = useState<CompanyProfile | null>(company);
  const [fields, setFields] = useState<Fields>(() => fieldsOf(company));
  const [logo, setLogo] = useState<string | null>(company?.logo_data_url ?? null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [logoProblem, setLogoProblem] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const refs = { name: nameRef, address: addressRef, phone: phoneRef, email: emailRef };
  const unchangedHintId = useId();

  const initial = fieldsOf(stored);
  const logoChanged = logo !== (stored?.logo_data_url ?? null);
  const dirty = logoChanged || ORDER.some((key) => fields[key] !== initial[key]);
  const showUnchanged = stored !== null && !dirty && !busy;
  useDirtyForm(dirty);

  const change = (key: FieldKey) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.currentTarget.value;
    setFields((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  async function pickLogo(file: File) {
    setProcessing(true);
    setLogoProblem(null);
    try {
      await yieldToPaint();
      const canvas = await loadFitted(file, LOGO_MAX_SIDE, LOGO_MAX_SIDE);
      setLogo(encodeLogo(canvas).dataUrl);
    } catch (error) {
      setLogoProblem(error instanceof ImageError ? error.message : "Gambar tidak bisa diproses. Pilih file lain.");
    } finally {
      setProcessing(false);
    }
  }

  async function reloadLatest() {
    const latest = await getInvoiceSettings();
    if (!latest.ok) {
      setFailure(messageFor(latest.error.key));
      return;
    }
    setStored(latest.data.company);
    setFields(fieldsOf(latest.data.company));
    setLogo(latest.data.company?.logo_data_url ?? null);
    setErrors({});
    setFailure(CONFLICT);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    const found = problems(fields);
    setErrors(found);
    const first = ORDER.find((key) => found[key]);
    if (first) {
      refs[first].current?.focus();
      return;
    }

    setBusy(true);
    setFailure(null);
    const result = await saveCompanyProfile({
      expected_version: stored?.version,
      name: fields.name.trim(),
      address: fields.address.trim(),
      phone: fields.phone.trim() || null,
      email: fields.email.trim() || null,
      logo_data_url: logo,
    });

    if (result.ok) {
      setStored(result.data);
      setFields(fieldsOf(result.data));
      setLogo(result.data.logo_data_url);
      toast.success("Profil perusahaan tersimpan.");
      void refresh();
    } else if (result.error.key === "invalid_phone") {
      setErrors({ phone: PHONE_MESSAGE });
      phoneRef.current?.focus();
    } else if (result.error.key === "invalid_email") {
      setErrors({ email: EMAIL_MESSAGE });
      emailRef.current?.focus();
    } else if (result.error.key === "version_conflict") {
      await reloadLatest();
    } else {
      setFailure(FAILURES[result.error.key] ?? messageFor(result.error.key));
    }
    setBusy(false);
  }

  return (
    <Section title="Perusahaan">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {!stored && <Banner tone="info">Profil belum diisi. Isi nama dan alamat perusahaan agar invoice bisa dibuat.</Banner>}
        <TextField
          ref={nameRef}
          label="Nama perusahaan"
          capitalizeWords
          value={fields.name}
          maxLength={NAME_MAX}
          autoComplete="organization"
          error={errors.name}
          onChange={change("name")}
        />
        <TextArea
          ref={addressRef}
          label="Alamat"
          value={fields.address}
          maxLength={ADDRESS_MAX}
          autoComplete="off"
          error={errors.address}
          onChange={change("address")}
        />
        <TextField
          ref={phoneRef}
          label="Telepon"
          optional
          type="tel"
          inputMode="tel"
          value={fields.phone}
          autoComplete="off"
          error={errors.phone}
          onChange={change("phone")}
        />
        <TextField
          ref={emailRef}
          label="Email"
          optional
          type="email"
          inputMode="email"
          value={fields.email}
          autoComplete="off"
          autoCapitalize="none"
          error={errors.email}
          onChange={change("email")}
        />

        <div className="flex flex-col gap-2">
          <p className="text-base font-bold text-ink">
            Logo<span className="font-normal text-ink-soft"> (opsional)</span>
          </p>
          <p className="text-base text-ink-soft">Gambar PNG atau JPEG. Ukurannya diperkecil otomatis.</p>
          <div className={cn("flex items-center justify-center rounded-card border border-edge bg-white p-3", logo ? "min-h-32" : "min-h-20")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL held in memory, not a file for the image optimiser */}
            {logo ? <img src={logo} alt="Logo perusahaan" className="max-h-32 max-w-full object-contain" /> : <p className="text-base text-ink-soft">Belum ada logo.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <FileButton accept={IMAGE_ACCEPT} disabled={processing} onFile={pickLogo}>
              Pilih logo
            </FileButton>
            {logo && (
              <Button
                variant="secondary"
                disabled={processing}
                onClick={() => {
                  setLogo(null);
                  setLogoProblem(null);
                              }}
              >
                Hapus logo
              </Button>
            )}
          </div>
          {processing && (
            <p role="status" className="text-base text-ink-soft">
              Memproses gambar…
            </p>
          )}
          {logoProblem && <FieldError>{logoProblem}</FieldError>}
          {logoChanged && !processing && <p className="text-base text-ink-soft">Logo ini belum disimpan. Tekan Simpan profil.</p>}
        </div>

        {failure && <Banner tone="danger">{failure}</Banner>}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <Button
            type="submit"
            size="lg"
            loading={busy}
            loadingLabel="Menyimpan…"
            aria-disabled={!dirty || undefined}
            aria-describedby={showUnchanged ? unchangedHintId : undefined}
            className="w-full sm:w-auto"
          >
            Simpan profil
          </Button>
          {showUnchanged && (
            <p id={unchangedHintId} className="text-base text-ink-soft">
              Belum ada perubahan untuk disimpan.
            </p>
          )}
        </div>
      </form>
    </Section>
  );
}
