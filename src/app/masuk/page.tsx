"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  SIGN_IN_MESSAGES,
  clearSignedOutReason,
  readSignedOutReason,
  signInWithUsername,
  useSession,
} from "@/lib/auth";
import { APP_NAME } from "@/lib/config";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";

export default function MasukPage() {
  const { status } = useSession();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(() =>
    readSignedOutReason() === "inactive" ? SIGN_IN_MESSAGES.inactive : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status === "signedIn") router.replace("/");
  }, [status, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    clearSignedOutReason();
    const missingUsername = username.trim() === "" ? "Isi username." : null;
    const missingPassword = password === "" ? "Isi password." : null;
    setUsernameError(missingUsername);
    setPasswordError(missingPassword);
    setFormError(null);
    if (missingUsername || missingPassword) {
      (missingUsername ? usernameRef : passwordRef).current?.focus();
      return;
    }

    setSubmitting(true);
    const result = await signInWithUsername(username, password);
    if (!result.ok) {
      setFormError(result.message);
      setSubmitting(false);
    }
  };

  const ready = status === "signedOut";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(24px,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="" width={48} height={48} className="size-10 rounded-control" priority />
        <div>
          <p translate="no" className="text-2xl font-bold text-ink">{APP_NAME}</p>
          <p className="text-base text-ink-soft">Buku kas kios</p>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-[16px] shadow-card sm:p-[20px]">
        <h1 className="text-xl font-bold leading-tight">Masuk</h1>
        {ready ? (
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
            {formError && <Banner tone="danger">{formError}</Banner>}
            <TextField
              ref={usernameRef}
              label="Username"
              name="username"
              value={username}
              onChange={(event) => setUsername(event.currentTarget.value)}
              error={usernameError}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
            />
            <PasswordField
              ref={passwordRef}
              label="Password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
              error={passwordError}
              enterKeyHint="go"
            />
            <Button type="submit" size="lg" fullWidth loading={submitting} loadingLabel="Sedang masuk…" className="mt-1">
              Masuk
            </Button>
            <p className="text-base text-ink-soft">Lupa password? Minta manager mengaturnya ulang.</p>
          </form>
        ) : (
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">Memuat…</span>
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-12" />
          </div>
        )}
      </div>
    </main>
  );
}
