"use client";

import { useRef, useState, type FormEvent } from "react";
import { changePassword, useMe, useSession } from "@/lib/auth";
import { validatePassword } from "@/lib/validation";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { useToast } from "@/components/ui/toast";
import { SectionCard } from "./section-card";

type Errors = { current: string | null; next: string | null; confirm: string | null };
const NO_ERRORS: Errors = { current: null, next: null, confirm: null };

function validate(current: string, next: string, confirm: string): Errors {
  return {
    current: current === "" ? "Isi password sekarang." : null,
    next:
      next === ""
        ? "Isi password baru."
        : (validatePassword(next) ?? (next === current ? "Password baru harus berbeda dari yang lama." : null)),
    confirm:
      confirm === ""
        ? "Ulangi password baru."
        : next !== confirm
          ? "Password baru tidak sama. Ketik ulang."
          : null,
  };
}

export function ChangePasswordForm() {
  const me = useMe();
  const { refresh } = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>(NO_ERRORS);
  const [failure, setFailure] = useState<string | null>(null);
  const toast = useToast();
  const [done, setDone] = useState<"reminder" | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    setDone(null);

    const found = validate(current, next, confirm);
    setErrors(found);
    const first = found.current ? currentRef : found.next ? nextRef : found.confirm ? confirmRef : null;
    if (first) {
      first.current?.focus();
      return;
    }

    setBusy(true);
    const result = await changePassword(me.username, current, next);
    if (!result.ok) {
      if (result.field === "current") {
        setErrors({ ...NO_ERRORS, current: result.message });
        currentRef.current?.focus();
      } else if (result.field === "new") {
        setErrors({ ...NO_ERRORS, next: result.message });
        nextRef.current?.focus();
      } else {
        setFailure(result.message);
      }
      setBusy(false);
      return;
    }

    setCurrent("");
    setNext("");
    setConfirm("");
    if (result.reminderCleared) toast.success("Password berhasil diganti.");
    setDone(result.reminderCleared ? null : "reminder");
    await refresh();
    setBusy(false);
  };

  return (
    <SectionCard title="Ganti password">
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PasswordField
          ref={currentRef}
          label="Password sekarang"
          name="current-password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.currentTarget.value)}
          error={errors.current}
        />
        <PasswordField
          ref={nextRef}
          label="Password baru"
          name="new-password"
          autoComplete="new-password"
          hint="Minimal 8 karakter, berisi huruf dan angka."
          value={next}
          onChange={(event) => setNext(event.currentTarget.value)}
          error={errors.next}
        />
        <PasswordField
          ref={confirmRef}
          label="Ulangi password baru"
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.currentTarget.value)}
          error={errors.confirm}
        />
        {failure && <Banner tone="danger">{failure}</Banner>}
        {done === "reminder" && (
          <Banner tone="warning" title="Password berhasil diganti.">
            Pengingat di bagian atas belum bisa dihapus. Ganti password sekali lagi saat internet lancar.
          </Banner>
        )}
        <Button type="submit" size="lg" loading={busy} loadingLabel="Menyimpan…" className="w-full sm:w-auto sm:self-start">
          Simpan password baru
        </Button>
      </form>
    </SectionCard>
  );
}
