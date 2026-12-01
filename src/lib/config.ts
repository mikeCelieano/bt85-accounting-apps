export const APP_NAME = "BT85";
export const APP_TIMEZONE = "Asia/Jakarta";
export const AUTH_EMAIL_DOMAIN = "login.bt85.invalid";

// Next inlines NEXT_PUBLIC_* only for a literal `process.env.NAME` read, so each needs its own accessor.
export function SUPABASE_URL(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!value) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  return process.env.NODE_ENV === "development" ? reachableFromThisDevice(value) : value;
}

const LOOPBACK = ["127.0.0.1", "localhost"];

// A phone opens the dev server by the PC's LAN address; the local Supabase stack runs on that same PC, so use that host too.
function reachableFromThisDevice(url: string): string {
  if (typeof window === "undefined") return url;
  const target = new URL(url);
  const page = window.location.hostname;
  if (!LOOPBACK.includes(target.hostname) || LOOPBACK.includes(page)) return url;
  target.hostname = page;
  return target.origin;
}

export function SUPABASE_PUBLISHABLE_KEY(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!value) throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set");
  return value;
}
