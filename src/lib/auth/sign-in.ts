import { getSupabase } from "@/lib/supabase/client";
import { clearCachedContexts } from "./context-cache";
import { usernameToEmail } from "./email";

export type SignInResult = { ok: true } | { ok: false; message: string };

export const SIGN_IN_MESSAGES = {
  wrongCredentials: "Username atau password salah. Coba lagi.",
  inactive: "Akun Anda tidak aktif. Hubungi manager.",
  rateLimited: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
  offline: "Tidak ada internet. Periksa sambungan lalu coba lagi.",
  unknown: "Belum bisa masuk. Coba lagi sebentar lagi.",
} as const;

export type AuthFailure = { name?: string; code?: string; status?: number; message?: string };

export function authErrorMessage(error: AuthFailure): string {
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return SIGN_IN_MESSAGES.offline;
  if (error.code === "user_banned") return SIGN_IN_MESSAGES.inactive;
  if (error.status === 429 || error.code === "over_request_rate_limit") return SIGN_IN_MESSAGES.rateLimited;
  if (
    error.code === "invalid_credentials" ||
    error.code === "validation_failed" ||
    error.code === "email_address_invalid" ||
    /invalid login credentials/i.test(error.message ?? "")
  ) {
    return SIGN_IN_MESSAGES.wrongCredentials;
  }
  return SIGN_IN_MESSAGES.unknown;
}

export async function signInWithUsername(username: string, password: string): Promise<SignInResult> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, message: SIGN_IN_MESSAGES.offline };
  }
  try {
    const { error } = await getSupabase().auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    if (error) return { ok: false, message: authErrorMessage(error) };
    return { ok: true };
  } catch (thrown) {
    if (thrown instanceof TypeError) return { ok: false, message: SIGN_IN_MESSAGES.offline };
    return { ok: false, message: SIGN_IN_MESSAGES.unknown };
  }
}

export type SignOutOptions = {
  /** Resolve `false` to keep the user signed in, e.g. while entries are still waiting to be sent. */
  beforeSignOut?: () => Promise<boolean>;
};

export async function signOut(options: SignOutOptions = {}): Promise<boolean> {
  if (options.beforeSignOut && !(await options.beforeSignOut())) return false;
  // Local scope: global would also sign out the same account on other devices, and local works offline.
  await getSupabase().auth.signOut({ scope: "local" });
  clearCachedContexts();
  return true;
}
