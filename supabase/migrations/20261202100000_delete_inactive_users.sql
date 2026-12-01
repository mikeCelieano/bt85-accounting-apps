-- Deleting an account keeps the profile row, because history points at it; the row is retired instead.
alter table public.profiles
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (user_id),
  add constraint profiles_deleted_inactive check (deleted_at is null or not is_active);

create index profiles_deleted_by_idx on public.profiles (deleted_by) where deleted_by is not null;

-- A retired profile never changes again, and nobody gets access through it.
create function private.guard_deleted_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'not_editable';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_deleted
  before update on public.profiles
  for each row execute function private.guard_deleted_profile();

create or replace function private.replace_account_access(p_user_id uuid, p_account_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce(array(select distinct x from unnest(p_account_ids) as x where x is not null), '{}');
begin
  if exists (select 1 from public.profiles p where p.user_id = p_user_id and p.deleted_at is not null) then
    raise exception 'not_editable';
  end if;
  if (select count(*) from public.accounts a where a.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'inactive_reference';
  end if;

  delete from public.account_access where user_id = p_user_id and account_id <> all (v_ids);
  insert into public.account_access (user_id, account_id)
  select p_user_id, x from unnest(v_ids) as x
  on conflict do nothing;

  return v_ids;
end;
$$;

create or replace function public.list_users_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return (
    select coalesce(
             jsonb_agg(private.profile_admin_json(p.user_id) order by (p.role = 'manager') desc, lower(p.name)),
             '[]'::jsonb
           )
      from public.profiles p
     where p.deleted_at is null
  );
end;
$$;

-- Only an inactive account can go. The name and note stay for history; phone and email are personal data and are cleared.
-- The username becomes a unique tombstone so the original one can be used again.
create function public.admin_delete_profile(p_actor uuid, p_user_id uuid, p_expected_version integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.profiles;
begin
  perform private.use_manager_actor(p_actor);
  perform pg_advisory_xact_lock(hashtextextended('managers', 0));
  if p_user_id = p_actor then
    raise exception 'self_change';
  end if;

  select * into v_current from public.profiles p where p.user_id = p_user_id for update;
  if not found or v_current.deleted_at is not null then
    raise exception 'not_editable';
  end if;
  if p_expected_version is not null and p_expected_version <> v_current.version then
    raise exception 'version_conflict';
  end if;
  if v_current.is_active then
    raise exception 'user_active';
  end if;

  delete from public.account_access where user_id = p_user_id;
  update public.profiles
     set username = 'x.' || substr(replace(p_user_id::text, '-', ''), 1, 12),
         phone_number = null,
         email = null,
         signs_invoices = false,
         deleted_at = now(),
         deleted_by = p_actor
   where user_id = p_user_id;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
end;
$$;

revoke all on function public.admin_delete_profile(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_delete_profile(uuid, uuid, integer) to service_role;
