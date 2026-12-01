const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
const PHONE_PATTERN = /^08[0-9]{8,11}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validateUsername(value: string): string | null {
  const username = normalizeUsername(value);
  if (username === "") return "Isi username.";
  if (!USERNAME_PATTERN.test(username)) {
    return "Username harus 3 sampai 30 karakter. Boleh huruf, angka, titik, dan garis bawah (_).";
  }
  return null;
}

export function validatePassword(value: string): string | null {
  if (value === "") return "Isi password.";
  if (value.length < PASSWORD_MIN) return "Password minimal 8 karakter.";
  // bcrypt only reads the first 72 bytes, so the limit is counted in bytes.
  if (new TextEncoder().encode(value).length > PASSWORD_MAX) return "Password maksimal 72 karakter.";
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return "Password harus punya huruf dan angka.";
  return null;
}

/** `+62 812-3456-7890`, `62812...` and `0812...` all become `0812...`. */
export function normalizePhone(value: string): string {
  const compact = value.replace(/[\s\-().]/g, "");
  if (compact.startsWith("+62")) return `0${compact.slice(3).replace(/^0/, "")}`;
  if (compact.startsWith("62")) return `0${compact.slice(2).replace(/^0/, "")}`;
  return compact;
}

/** Phone is optional: an empty value is valid. */
export function validatePhone(value: string): string | null {
  if (value.trim() === "") return null;
  if (!PHONE_PATTERN.test(normalizePhone(value))) {
    return "Nomor HP belum benar. Contoh: 081234567890.";
  }
  return null;
}

/** Email is optional: an empty value is valid. */
export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (email === "") return null;
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return "Alamat email belum benar. Contoh: nama@contoh.com.";
  }
  return null;
}

export function validateName(value: string): string | null {
  const name = value.trim();
  if (name === "") return "Isi nama.";
  if (name.length > 100) return "Nama maksimal 100 huruf.";
  return null;
}
