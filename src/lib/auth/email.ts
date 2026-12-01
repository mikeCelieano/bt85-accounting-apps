import { AUTH_EMAIL_DOMAIN } from "@/lib/config";

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}
