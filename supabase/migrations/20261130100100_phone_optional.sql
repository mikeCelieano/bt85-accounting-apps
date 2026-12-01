-- A phone number is optional for every profile; a blank value is stored as null.
alter table public.profiles alter column phone_number drop not null;
alter table public.profiles drop constraint profiles_phone_format;
alter table public.profiles
  add constraint profiles_phone_format check (phone_number is null or phone_number ~ '^08[0-9]{8,11}$');

create or replace function private.assert_profile_fields(
  p_username text,
  p_name text,
  p_phone_number text,
  p_email text,
  p_role text,
  p_note text
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_username is null or p_username !~ '^[a-z0-9._]{3,30}$' then
    raise exception 'invalid_username';
  end if;
  if p_name is null or char_length(p_name) not between 1 and 100 or p_name <> btrim(p_name) then
    raise exception 'invalid_text';
  end if;
  if p_phone_number is not null and p_phone_number !~ '^08[0-9]{8,11}$' then
    raise exception 'invalid_phone';
  end if;
  if p_email is not null
     and (char_length(p_email) > 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'invalid_email';
  end if;
  if p_role is null or p_role not in ('staff', 'manager') then
    raise exception 'invalid_text';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'invalid_text';
  end if;
end;
$$;

create or replace function public.admin_create_profile(
  p_actor uuid,
  p_user_id uuid,
  p_username text,
  p_name text,
  p_phone_number text,
  p_email text,
  p_role text,
  p_note text,
  p_account_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := nullif(btrim(p_phone_number), '');
begin
  perform private.use_manager_actor(p_actor);
  perform private.assert_profile_fields(p_username, p_name, v_phone, p_email, p_role, p_note);

  insert into public.profiles (user_id, username, name, phone_number, email, role, note)
  values (p_user_id, p_username, p_name, v_phone, p_email, p_role, p_note);

  if p_role = 'staff' and p_account_ids is not null then
    perform private.replace_account_access(p_user_id, p_account_ids);
  end if;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
end;
$$;

create or replace function public.admin_update_profile(
  p_actor uuid,
  p_user_id uuid,
  p_expected_version integer,
  p_username text,
  p_name text,
  p_phone_number text,
  p_email text,
  p_role text,
  p_note text,
  p_account_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := nullif(btrim(p_phone_number), '');
  v_current public.profiles;
begin
  perform private.use_manager_actor(p_actor);
  perform private.assert_profile_fields(p_username, p_name, v_phone, p_email, p_role, p_note);
  perform pg_advisory_xact_lock(hashtextextended('managers', 0));

  select * into v_current from public.profiles p where p.user_id = p_user_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if p_expected_version is not null and p_expected_version <> v_current.version then
    raise exception 'version_conflict';
  end if;

  if p_role <> v_current.role then
    if p_user_id = p_actor then
      raise exception 'self_change';
    end if;
    if v_current.role = 'manager' and v_current.is_active and not exists (
      select 1 from public.profiles p where p.role = 'manager' and p.is_active and p.user_id <> p_user_id
    ) then
      raise exception 'last_manager';
    end if;
  end if;

  update public.profiles
     set username = p_username, name = p_name, phone_number = v_phone,
         email = p_email, role = p_role, note = p_note
   where user_id = p_user_id;

  if p_account_ids is not null then
    perform private.replace_account_access(p_user_id, p_account_ids);
  end if;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
end;
$$;
