export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string };

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
const PHONE_PATTERN = /^08[0-9]{8,11}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ok = <T>(value: T): FieldResult<T> => ({ ok: true, value });
const fail = <T>(error: string): FieldResult<T> => ({ ok: false, error });

export function parseUsername(input: unknown): FieldResult<string> {
  if (typeof input !== 'string') return fail('invalid_username');
  const value = input.trim().toLowerCase();
  return USERNAME_PATTERN.test(value) ? ok(value) : fail('invalid_username');
}

export function parseName(input: unknown): FieldResult<string> {
  if (typeof input !== 'string') return fail('invalid_text');
  const value = input.trim();
  return value.length >= 1 && value.length <= 100 ? ok(value) : fail('invalid_text');
}

function normalizePhone(input: string): string {
  const compact = input.replace(/[\s\-().]/g, '');
  if (compact.startsWith('+62')) return `0${compact.slice(3).replace(/^0/, '')}`;
  if (compact.startsWith('62')) return `0${compact.slice(2).replace(/^0/, '')}`;
  return compact;
}

export function parsePhone(input: unknown): FieldResult<string | null> {
  if (input === null || input === undefined) return ok(null);
  if (typeof input !== 'string') return fail('invalid_phone');
  const trimmed = input.trim();
  if (trimmed === '') return ok(null);
  const value = normalizePhone(trimmed);
  return PHONE_PATTERN.test(value) ? ok(value) : fail('invalid_phone');
}

export function parseOptionalBoolean(input: unknown): FieldResult<boolean | null> {
  if (input === undefined) return ok(null);
  return typeof input === 'boolean' ? ok(input) : fail('invalid_request');
}

export function parseEmail(input: unknown): FieldResult<string | null> {
  if (input === null || input === undefined) return ok(null);
  if (typeof input !== 'string') return fail('invalid_email');
  const value = input.trim();
  if (value === '') return ok(null);
  return value.length <= 254 && EMAIL_PATTERN.test(value) ? ok(value) : fail('invalid_email');
}

export function parseRole(input: unknown): FieldResult<'staff' | 'manager'> {
  return input === 'staff' || input === 'manager' ? ok(input) : fail('invalid_text');
}

export function parseNote(input: unknown): FieldResult<string | null> {
  if (input === null || input === undefined) return ok(null);
  if (typeof input !== 'string') return fail('invalid_text');
  const value = input.trim();
  if (value === '') return ok(null);
  return value.length <= 500 ? ok(value) : fail('invalid_text');
}

// bcrypt only reads the first 72 bytes, so longer passwords are refused instead of silently truncated.
export function parsePassword(input: unknown): FieldResult<string> {
  if (typeof input !== 'string') return fail('invalid_password');
  const bytes = new TextEncoder().encode(input).length;
  if (input.length < 8 || bytes > 72) return fail('invalid_password');
  if (!/[A-Za-z]/.test(input) || !/[0-9]/.test(input)) return fail('invalid_password');
  return ok(input);
}

export function parseUuid(input: unknown): FieldResult<string> {
  return typeof input === 'string' && UUID_PATTERN.test(input) ? ok(input.toLowerCase()) : fail('invalid_request');
}

export function parseAccountIds(input: unknown): FieldResult<string[]> {
  if (input === undefined || input === null) return ok([]);
  if (!Array.isArray(input)) return fail('invalid_request');
  const ids: string[] = [];
  for (const item of input) {
    const id = parseUuid(item);
    if (!id.ok) return id;
    ids.push(id.value);
  }
  return ok([...new Set(ids)]);
}
