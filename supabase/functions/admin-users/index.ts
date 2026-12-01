import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  parseAccountIds,
  parseEmail,
  parseName,
  parseNote,
  parseOptionalBoolean,
  parsePassword,
  parsePhone,
  parseRole,
  parseUsername,
  parseUuid,
} from './validation.ts';

// Must match AUTH_EMAIL_DOMAIN in the app (src/lib/config.ts).
const AUTH_EMAIL_DOMAIN = 'login.bt85.invalid';
const BAN_FOREVER = '876000h';

const KNOWN_ERRORS = new Set([
  'not_authenticated', 'forbidden', 'inactive_user', 'outside_window', 'future_date', 'account_not_allowed',
  'inactive_reference', 'invalid_category', 'same_account', 'invalid_amount', 'invalid_text', 'invalid_range', 'version_conflict',
  'not_editable', 'already_voided', 'request_pending', 'request_stale', 'duplicate_id', 'duplicate_name', 'in_use',
  'system_row', 'last_manager', 'self_change', 'user_active',
  'invalid_username', 'invalid_phone', 'invalid_email', 'invalid_password', 'duplicate_username',
  'invalid_request', 'server_error',
]);

const allowedOrigins = new Set([
  'http://localhost:3000',
  ...(Deno.env.get('APP_ORIGINS') ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);

type Payload = Record<string, unknown>;
type Failure = { ok: false; error: string };
type Reply = Record<string, unknown>;

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
  };
  if (origin && allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function reply(cors: Record<string, string>, body: Reply, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const failure = (error: string): Failure => ({ ok: false, error });

function serviceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? secretKeys.default;
  if (!url || !key) throw new Error('Supabase service credentials are not configured');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function databaseErrorKey(error: { message?: string }): string {
  const key = error.message ?? '';
  if (KNOWN_ERRORS.has(key)) return key;
  console.error('admin-users database error:', key);
  return 'server_error';
}

function authErrorKey(error: { code?: string; message?: string }): string {
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return 'duplicate_username';
  if (error.code === 'weak_password') return 'invalid_password';
  console.error('admin-users auth error:', error.code, error.message);
  return 'server_error';
}

function anonClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, string>;
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? publishableKeys.default;
  if (!url || !key) throw new Error('Supabase public credentials are not configured');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function authenticate(admin: SupabaseClient, request: Request): Promise<{ userId: string } | Failure> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return failure('not_authenticated');

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return failure('not_authenticated');

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile || !profile.is_active) return failure('inactive_user');
  if (profile.role !== 'manager') return failure('forbidden');
  return { userId: data.user.id };
}

async function usernameTaken(admin: SupabaseClient, username: string, exceptUserId?: string): Promise<boolean> {
  let query = admin.from('profiles').select('user_id').eq('username', username);
  if (exceptUserId) query = query.neq('user_id', exceptUserId);
  const { data, error } = await query.limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

async function createUser(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const username = parseUsername(payload.username);
  if (!username.ok) return failure(username.error);
  const name = parseName(payload.name);
  if (!name.ok) return failure(name.error);
  const phone = parsePhone(payload.phone_number);
  if (!phone.ok) return failure(phone.error);
  const email = parseEmail(payload.email);
  if (!email.ok) return failure(email.error);
  const role = parseRole(payload.role);
  if (!role.ok) return failure(role.error);
  const note = parseNote(payload.note);
  if (!note.ok) return failure(note.error);
  const password = parsePassword(payload.password);
  if (!password.ok) return failure(password.error);
  const accountIds = parseAccountIds(payload.account_ids);
  if (!accountIds.ok) return failure(accountIds.error);
  const signsInvoices = parseOptionalBoolean(payload.signs_invoices);
  if (!signsInvoices.ok) return failure(signsInvoices.error);

  if (await usernameTaken(admin, username.value)) return failure('duplicate_username');

  const created = await admin.auth.admin.createUser({
    email: `${username.value}@${AUTH_EMAIL_DOMAIN}`,
    password: password.value,
    email_confirm: true,
  });
  if (created.error || !created.data.user) return failure(authErrorKey(created.error ?? {}));
  const userId = created.data.user.id;

  const profile = await admin.rpc('admin_create_profile', {
    p_actor: actorId,
    p_user_id: userId,
    p_username: username.value,
    p_name: name.value,
    p_phone_number: phone.value,
    p_email: email.value,
    p_role: role.value,
    p_note: note.value,
    p_account_ids: accountIds.value,
    p_signs_invoices: signsInvoices.value ?? true,
  });
  if (profile.error) {
    await admin.auth.admin.deleteUser(userId);
    return failure(databaseErrorKey(profile.error));
  }
  return { ok: true, user: profile.data };
}

async function loadProfile(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin
    .from('profiles')
    .select('username, name, phone_number, email, role, note, is_active')
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function updateUser(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const userId = parseUuid(payload.user_id);
  if (!userId.ok) return failure(userId.error);
  const current = await loadProfile(admin, userId.value);
  if (!current) return failure('not_editable');

  const username = 'username' in payload ? parseUsername(payload.username) : { ok: true as const, value: current.username as string };
  if (!username.ok) return failure(username.error);
  const name = 'name' in payload ? parseName(payload.name) : { ok: true as const, value: current.name as string };
  if (!name.ok) return failure(name.error);
  const phone = 'phone_number' in payload ? parsePhone(payload.phone_number) : { ok: true as const, value: (current.phone_number as string | null) ?? null };
  if (!phone.ok) return failure(phone.error);
  const email = 'email' in payload ? parseEmail(payload.email) : { ok: true as const, value: (current.email as string | null) ?? null };
  if (!email.ok) return failure(email.error);
  const role = 'role' in payload ? parseRole(payload.role) : { ok: true as const, value: current.role as 'staff' | 'manager' };
  if (!role.ok) return failure(role.error);
  const note = 'note' in payload ? parseNote(payload.note) : { ok: true as const, value: (current.note as string | null) ?? null };
  if (!note.ok) return failure(note.error);
  const accountIds = 'account_ids' in payload ? parseAccountIds(payload.account_ids) : { ok: true as const, value: null };
  if (!accountIds.ok) return failure(accountIds.error);
  const signsInvoices = parseOptionalBoolean(payload.signs_invoices);
  if (!signsInvoices.ok) return failure(signsInvoices.error);

  const expectedVersion = payload.expected_version;
  if (expectedVersion !== undefined && !Number.isInteger(expectedVersion)) return failure('invalid_request');

  const renamed = username.value !== current.username;
  if (renamed) {
    if (await usernameTaken(admin, username.value, userId.value)) return failure('duplicate_username');
    const synced = await admin.auth.admin.updateUserById(userId.value, {
      email: `${username.value}@${AUTH_EMAIL_DOMAIN}`,
      email_confirm: true,
    });
    if (synced.error) return failure(authErrorKey(synced.error));
  }

  const updated = await admin.rpc('admin_update_profile', {
    p_actor: actorId,
    p_user_id: userId.value,
    p_expected_version: expectedVersion ?? null,
    p_username: username.value,
    p_name: name.value,
    p_phone_number: phone.value,
    p_email: email.value,
    p_role: role.value,
    p_note: note.value,
    p_account_ids: accountIds.value,
    p_signs_invoices: signsInvoices.value,
  });
  if (updated.error) {
    if (renamed) {
      await admin.auth.admin.updateUserById(userId.value, {
        email: `${current.username}@${AUTH_EMAIL_DOMAIN}`,
        email_confirm: true,
      });
    }
    return failure(databaseErrorKey(updated.error));
  }
  return { ok: true, user: updated.data };
}

async function setActive(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const userId = parseUuid(payload.user_id);
  if (!userId.ok) return failure(userId.error);
  if (typeof payload.active !== 'boolean') return failure('invalid_request');
  const active = payload.active;

  // Deactivation writes the flag first (it stops access at once and carries the guards);
  // activation lifts the ban first so a failure never leaves an active flag on a banned login.
  if (!active) {
    const flagged = await admin.rpc('admin_set_active', { p_actor: actorId, p_user_id: userId.value, p_active: false });
    if (flagged.error) return failure(databaseErrorKey(flagged.error));
    const banned = await admin.auth.admin.updateUserById(userId.value, { ban_duration: BAN_FOREVER });
    if (banned.error) {
      await admin.rpc('admin_set_active', { p_actor: actorId, p_user_id: userId.value, p_active: true });
      return failure(authErrorKey(banned.error));
    }
    return { ok: true, user: flagged.data };
  }

  const unbanned = await admin.auth.admin.updateUserById(userId.value, { ban_duration: 'none' });
  if (unbanned.error) return failure(authErrorKey(unbanned.error));
  const flagged = await admin.rpc('admin_set_active', { p_actor: actorId, p_user_id: userId.value, p_active: true });
  if (flagged.error) {
    await admin.auth.admin.updateUserById(userId.value, { ban_duration: BAN_FOREVER });
    return failure(databaseErrorKey(flagged.error));
  }
  return { ok: true, user: flagged.data };
}

// The profile is retired first and refuses an active account; only then is the login renamed, so the old username can be used again.
async function deleteUser(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const userId = parseUuid(payload.user_id);
  if (!userId.ok) return failure(userId.error);
  const expectedVersion = payload.expected_version;
  if (expectedVersion !== undefined && !Number.isInteger(expectedVersion)) return failure('invalid_request');
  if (userId.value === actorId) return failure('self_change');

  const deleted = await admin.rpc('admin_delete_profile', {
    p_actor: actorId,
    p_user_id: userId.value,
    p_expected_version: expectedVersion ?? null,
  });
  if (deleted.error) return failure(databaseErrorKey(deleted.error));

  let retired = await admin.auth.admin.updateUserById(userId.value, {
    email: `deleted.${userId.value}@${AUTH_EMAIL_DOMAIN}`,
    email_confirm: true,
    ban_duration: BAN_FOREVER,
  });
  if (retired.error) {
    retired = await admin.auth.admin.updateUserById(userId.value, {
      email: `deleted.${userId.value}@${AUTH_EMAIL_DOMAIN}`,
      email_confirm: true,
      ban_duration: BAN_FOREVER,
    });
  }
  if (retired.error) return failure(authErrorKey(retired.error));
  return { ok: true };
}

async function resetPassword(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const userId = parseUuid(payload.user_id);
  if (!userId.ok) return failure(userId.error);
  const password = parsePassword(payload.password);
  if (!password.ok) return failure(password.error);
  if (!(await loadProfile(admin, userId.value))) return failure('not_editable');

  const changed = await admin.auth.admin.updateUserById(userId.value, { password: password.value });
  if (changed.error) return failure(authErrorKey(changed.error));

  const flagged = await admin.rpc('admin_clear_password_changed', { p_actor: actorId, p_user_id: userId.value });
  if (flagged.error) return failure(databaseErrorKey(flagged.error));
  return { ok: true };
}

// Returns how many other logins could not be removed; the data is already gone, and a repeat of the full reset cleans up.
async function removeOtherLogins(admin: SupabaseClient, actorId: string): Promise<number> {
  const ids: string[] = [];
  const perPage = 200;
  for (let page = 1; ; page += 1) {
    const listed = await admin.auth.admin.listUsers({ page, perPage });
    if (listed.error) {
      console.error('admin-users could not list logins:', listed.error.message);
      return 1;
    }
    ids.push(...listed.data.users.map((user) => user.id));
    if (listed.data.users.length < perPage) break;
  }

  let left = 0;
  for (const id of ids) {
    if (id === actorId) continue;
    const removed = await admin.auth.admin.deleteUser(id);
    if (removed.error) {
      left += 1;
      console.error('admin-users could not remove a login:', removed.error.message);
    }
  }
  return left;
}

// The caller is already signed in; the password is asked again so a phone left open cannot wipe the business.
async function resetData(admin: SupabaseClient, actorId: string, payload: Payload): Promise<Reply> {
  const mode = payload.mode;
  if (mode !== 'transactions' && mode !== 'full') return failure('invalid_request');
  if (payload.confirm !== 'CONFIRM') return failure('invalid_request');
  const password = payload.password;
  if (typeof password !== 'string' || password.length === 0 || password.length > 200) return failure('invalid_request');

  const caller = await admin.auth.admin.getUserById(actorId);
  const email = caller.data.user?.email;
  if (caller.error || !email) return failure('server_error');

  const probe = anonClient();
  const signedIn = await probe.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    if (signedIn.error.code === 'invalid_credentials') return failure('wrong_password');
    console.error('admin-users password check failed:', signedIn.error.code, signedIn.error.message);
    return failure('server_error');
  }
  await probe.auth.signOut({ scope: 'local' });

  const reset = await admin.rpc('admin_reset_data', { p_actor: actorId, p_mode: mode });
  if (reset.error) return failure(databaseErrorKey(reset.error));
  if (mode === 'transactions') return { ok: true, mode };
  return { ok: true, mode, auth_leftovers: await removeOtherLogins(admin, actorId) };
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(cors, failure('invalid_request'), 405);

  try {
    const admin = serviceClient();
    const actor = await authenticate(admin, request);
    if ('ok' in actor) return reply(cors, actor);

    let payload: Payload;
    try {
      payload = await request.json();
    } catch {
      return reply(cors, failure('invalid_request'));
    }
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      return reply(cors, failure('invalid_request'));
    }

    switch (payload.action) {
      case 'create_user':
        return reply(cors, await createUser(admin, actor.userId, payload));
      case 'update_user':
        return reply(cors, await updateUser(admin, actor.userId, payload));
      case 'set_active':
        return reply(cors, await setActive(admin, actor.userId, payload));
      case 'reset_password':
        return reply(cors, await resetPassword(admin, actor.userId, payload));
      case 'delete_user':
        return reply(cors, await deleteUser(admin, actor.userId, payload));
      case 'reset_data':
        return reply(cors, await resetData(admin, actor.userId, payload));
      default:
        return reply(cors, failure('invalid_request'));
    }
  } catch (error) {
    console.error('admin-users failed:', error instanceof Error ? error.message : error);
    return reply(cors, failure('server_error'), 500);
  }
});
