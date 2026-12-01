import { markPasswordChanged } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";
import { usernameToEmail } from "./email";
import { SIGN_IN_MESSAGES, authErrorMessage } from "./sign-in";

export type ChangePasswordResult =
  | { ok: true; reminderCleared: boolean }
  | { ok: false; field: "current" | "new" | null; message: string };

const MESSAGES = {
  wrongCurrent: "Password sekarang salah.",
  samePassword: "Password baru harus berbeda dari yang lama.",
  weak: "Password baru belum memenuhi aturan. Minimal 8 karakter, berisi huruf dan angka.",
  unknown: "Belum bisa mengganti password. Coba lagi sebentar lagi.",
} as const;

type AuthFailure = Parameters<typeof authErrorMessage>[0];

function updateFailure(error: AuthFailure): ChangePasswordResult {
  if (error.code === "same_password") return { ok: false, field: "new", message: MESSAGES.samePassword };
  if (error.code === "weak_password") return { ok: false, field: "new", message: MESSAGES.weak };
  const message = authErrorMessage(error);
  return { ok: false, field: null, message: message === SIGN_IN_MESSAGES.unknown ? MESSAGES.unknown : message };
}

/** Checks the current password again, sets the new one, then clears the server-side reminder. */
export async function changePassword(username: string, current: string, next: string): Promise<ChangePasswordResult> {
  try {
    const supabase = getSupabase();
    const verified = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password: current });
    if (verified.error) {
      const message = authErrorMessage(verified.error);
      return message === SIGN_IN_MESSAGES.wrongCredentials
        ? { ok: false, field: "current", message: MESSAGES.wrongCurrent }
        : { ok: false, field: null, message: message === SIGN_IN_MESSAGES.unknown ? MESSAGES.unknown : message };
    }
    const updated = await supabase.auth.updateUser({ password: next });
    if (updated.error) return updateFailure(updated.error);
    // The password is already changed; a dropped connection here must not leave the reminder behind.
    for (let attempt = 0; attempt < 3; attempt++) {
      if ((await markPasswordChanged()).ok) return { ok: true, reminderCleared: true };
    }
    return { ok: true, reminderCleared: false };
  } catch (thrown) {
    return { ok: false, field: null, message: thrown instanceof TypeError ? SIGN_IN_MESSAGES.offline : MESSAGES.unknown };
  }
}
