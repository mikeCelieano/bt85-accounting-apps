create function private.replace_account_access(p_user_id uuid, p_account_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce(array(select distinct x from unnest(p_account_ids) as x where x is not null), '{}');
begin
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

create function private.profile_admin_json(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.user_id,
    'username', p.username,
    'name', p.name,
    'phone_number', p.phone_number,
    'email', p.email,
    'role', p.role,
    'note', p.note,
    'is_active', p.is_active,
    'password_changed_at', p.password_changed_at,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'version', p.version,
    'account_ids', coalesce(
      (select jsonb_agg(a.account_id order by a.account_id) from public.account_access a where a.user_id = p.user_id),
      '[]'::jsonb
    )
  )
  from public.profiles p
  where p.user_id = p_user_id
$$;

create function public.list_users_admin()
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
  );
end;
$$;

create function public.save_account(
  p_id uuid,
  p_expected_version integer,
  p_name text,
  p_opening_balance bigint default 0,
  p_is_active boolean default true,
  p_sort_order integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_current public.accounts;
  v_row public.accounts;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 60, true);
  if p_opening_balance is null or p_opening_balance < 0 or p_opening_balance > 999999999999 then
    raise exception 'invalid_amount';
  end if;

  if p_id is null then
    insert into public.accounts (name, opening_balance, is_active, sort_order)
    values (
      v_name,
      p_opening_balance,
      coalesce(p_is_active, true),
      coalesce(p_sort_order, (select coalesce(max(a.sort_order), 0) + 10 from public.accounts a))
    )
    returning * into v_row;
  else
    select * into v_current from public.accounts a where a.id = p_id for update;
    if not found then
      raise exception 'not_editable';
    end if;
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;
    if v_current.is_default and not coalesce(p_is_active, v_current.is_active) then
      raise exception 'system_row';
    end if;

    update public.accounts
       set name = v_name,
           opening_balance = p_opening_balance,
           is_active = coalesce(p_is_active, v_current.is_active),
           sort_order = coalesce(p_sort_order, v_current.sort_order)
     where id = p_id
     returning * into v_row;
  end if;

  return to_jsonb(v_row);
exception when unique_violation then
  raise exception 'duplicate_name';
end;
$$;

create function public.set_default_account(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.accounts;
begin
  perform private.require_manager();
  perform pg_advisory_xact_lock(hashtextextended('default_account', 0));

  select * into v_row from public.accounts a where a.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if not v_row.is_active then
    raise exception 'inactive_reference';
  end if;

  if not v_row.is_default then
    update public.accounts set is_default = false where is_default;
    update public.accounts set is_default = true where id = p_id returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

create function public.delete_account(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.accounts;
begin
  perform private.require_manager();

  select * into v_row from public.accounts a where a.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_row.is_default then
    raise exception 'system_row';
  end if;
  if exists (select 1 from public.inflows i where i.account_id = p_id)
     or exists (select 1 from public.outflows o where o.account_id = p_id)
     or exists (select 1 from public.transfers t where p_id in (t.source_account_id, t.destination_account_id)) then
    raise exception 'in_use';
  end if;

  delete from public.accounts where id = p_id;
end;
$$;

create function public.list_categories_admin()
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
             jsonb_agg(
               jsonb_build_object(
                 'id', c.id,
                 'kind', c.kind,
                 'name', c.name,
                 'code', c.code,
                 'report_group', c.report_group,
                 'is_system', c.is_system,
                 'is_active', c.is_active,
                 'sort_order', c.sort_order,
                 'version', c.version,
                 'in_use', (
                   exists (select 1 from public.inflows i where i.category_id = c.id)
                   or exists (select 1 from public.outflows o where o.category_id = c.id)
                 ),
                 'subcategories', (
                   select coalesce(
                            jsonb_agg(
                              jsonb_build_object(
                                'id', s.id,
                                'name', s.name,
                                'code', s.code,
                                'is_system', s.is_system,
                                'is_active', s.is_active,
                                'sort_order', s.sort_order,
                                'version', s.version,
                                'in_use', (
                                  exists (select 1 from public.inflows i where i.subcategory_id = s.id)
                                  or exists (select 1 from public.outflows o where o.subcategory_id = s.id)
                                )
                              )
                              order by s.sort_order, lower(s.name)
                            ),
                            '[]'::jsonb
                          )
                     from public.subcategories s
                    where s.category_id = c.id
                 )
               )
               order by c.kind, c.sort_order, lower(c.name)
             ),
             '[]'::jsonb
           )
      from public.categories c
  );
end;
$$;

create function public.save_category(
  p_id uuid,
  p_expected_version integer,
  p_kind text,
  p_name text,
  p_report_group text default null,
  p_is_active boolean default true,
  p_sort_order integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_current public.categories;
  v_row public.categories;
  v_group text;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 60, true);
  if p_kind is null or p_kind not in ('inflow', 'outflow') then
    raise exception 'invalid_category';
  end if;

  if p_id is null then
    v_group := coalesce(p_report_group, case p_kind when 'inflow' then 'revenue' else 'opex' end);
    if not ((p_kind = 'inflow' and v_group in ('revenue', 'other_income'))
            or (p_kind = 'outflow' and v_group in ('cogs', 'opex', 'other_expense'))) then
      raise exception 'invalid_category';
    end if;

    insert into public.categories (kind, name, report_group, is_active, sort_order)
    values (
      p_kind,
      v_name,
      v_group,
      coalesce(p_is_active, true),
      coalesce(p_sort_order, (select coalesce(max(c.sort_order), 0) + 10 from public.categories c where c.kind = p_kind))
    )
    returning * into v_row;
  else
    select * into v_current from public.categories c where c.id = p_id for update;
    if not found then
      raise exception 'not_editable';
    end if;
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;
    if p_kind <> v_current.kind then
      raise exception 'invalid_category';
    end if;
    v_group := coalesce(p_report_group, v_current.report_group);
    if not ((v_current.kind = 'inflow' and v_group in ('revenue', 'other_income'))
            or (v_current.kind = 'outflow' and v_group in ('cogs', 'opex', 'other_expense'))) then
      raise exception 'invalid_category';
    end if;

    update public.categories
       set name = v_name,
           report_group = v_group,
           is_active = coalesce(p_is_active, v_current.is_active),
           sort_order = coalesce(p_sort_order, v_current.sort_order)
     where id = p_id
     returning * into v_row;
  end if;

  return to_jsonb(v_row);
exception when unique_violation then
  raise exception 'duplicate_name';
end;
$$;

create function public.delete_category(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.categories;
begin
  perform private.require_manager();

  select * into v_row from public.categories c where c.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_row.is_system then
    raise exception 'system_row';
  end if;
  if exists (select 1 from public.inflows i where i.category_id = p_id)
     or exists (select 1 from public.outflows o where o.category_id = p_id) then
    raise exception 'in_use';
  end if;

  delete from public.categories where id = p_id;
end;
$$;

create function public.save_subcategory(
  p_id uuid,
  p_expected_version integer,
  p_category_id uuid,
  p_name text,
  p_is_active boolean default true,
  p_sort_order integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_current public.subcategories;
  v_row public.subcategories;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 60, true);
  if not exists (select 1 from public.categories c where c.id = p_category_id) then
    raise exception 'invalid_category';
  end if;

  if p_id is null then
    insert into public.subcategories (category_id, name, is_active, sort_order)
    values (
      p_category_id,
      v_name,
      coalesce(p_is_active, true),
      coalesce(
        p_sort_order,
        (select coalesce(max(s.sort_order), 0) + 10
           from public.subcategories s
          where s.category_id = p_category_id and not s.is_system)
      )
    )
    returning * into v_row;
  else
    select * into v_current from public.subcategories s where s.id = p_id for update;
    if not found then
      raise exception 'not_editable';
    end if;
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;
    if p_category_id <> v_current.category_id then
      raise exception 'invalid_category';
    end if;

    update public.subcategories
       set name = v_name,
           is_active = coalesce(p_is_active, v_current.is_active),
           sort_order = coalesce(p_sort_order, v_current.sort_order)
     where id = p_id
     returning * into v_row;
  end if;

  return to_jsonb(v_row);
exception when unique_violation then
  raise exception 'duplicate_name';
end;
$$;

create function public.delete_subcategory(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.subcategories;
begin
  perform private.require_manager();

  select * into v_row from public.subcategories s where s.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_row.is_system then
    raise exception 'system_row';
  end if;
  if exists (select 1 from public.inflows i where i.subcategory_id = p_id)
     or exists (select 1 from public.outflows o where o.subcategory_id = p_id) then
    raise exception 'in_use';
  end if;

  delete from public.subcategories where id = p_id;
end;
$$;

-- Rapikan: moves entries to another subcategory of the same kind; each row is audited by the table trigger.
create function public.reassign_entries(p_kind text, p_entry_ids uuid[], p_new_subcategory_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_category_id uuid;
  v_found integer;
  v_updated integer;
begin
  perform private.require_manager();
  if p_kind is null or p_kind not in ('inflow', 'outflow') then
    raise exception 'invalid_category';
  end if;

  v_ids := array(select distinct x from unnest(p_entry_ids) as x where x is not null);
  if cardinality(v_ids) = 0 or cardinality(v_ids) > 1000 then
    raise exception 'invalid_text';
  end if;

  select s.category_id into v_category_id from public.subcategories s where s.id = p_new_subcategory_id;
  if not found then
    raise exception 'invalid_category';
  end if;
  perform private.assert_category(p_kind, v_category_id, p_new_subcategory_id);

  if p_kind = 'inflow' then
    perform 1 from public.inflows i where i.id = any (v_ids) order by i.id for update;
    select count(*) into v_found from public.inflows i where i.id = any (v_ids) and not i.is_in_out_total;
    if v_found <> cardinality(v_ids) then
      raise exception 'not_editable';
    end if;
    update public.inflows
       set category_id = v_category_id, subcategory_id = p_new_subcategory_id
     where id = any (v_ids) and subcategory_id <> p_new_subcategory_id;
  else
    perform 1 from public.outflows o where o.id = any (v_ids) order by o.id for update;
    select count(*) into v_found from public.outflows o where o.id = any (v_ids);
    if v_found <> cardinality(v_ids) then
      raise exception 'not_editable';
    end if;
    update public.outflows
       set category_id = v_category_id, subcategory_id = p_new_subcategory_id
     where id = any (v_ids) and subcategory_id <> p_new_subcategory_id;
  end if;
  get diagnostics v_updated = row_count;

  return jsonb_build_object('updated', v_updated);
end;
$$;

create function public.set_account_access(p_user_id uuid, p_account_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  perform private.require_manager();
  if p_account_ids is null then
    raise exception 'invalid_text';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = p_user_id) then
    raise exception 'not_editable';
  end if;

  v_ids := private.replace_account_access(p_user_id, p_account_ids);
  return jsonb_build_object('user_id', p_user_id, 'account_ids', to_jsonb(v_ids));
end;
$$;

-- Service-key entry points for the admin-users Edge Function; the actor is the verified manager.
create function private.use_manager_actor(p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p where p.user_id = p_actor and p.role = 'manager' and p.is_active
  ) then
    raise exception 'forbidden';
  end if;
  perform set_config('app.actor', p_actor::text, true);
end;
$$;

create function private.assert_profile_fields(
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
  if p_phone_number is null or p_phone_number !~ '^08[0-9]{8,11}$' then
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

create function public.admin_create_profile(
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
begin
  perform private.use_manager_actor(p_actor);
  perform private.assert_profile_fields(p_username, p_name, p_phone_number, p_email, p_role, p_note);

  insert into public.profiles (user_id, username, name, phone_number, email, role, note)
  values (p_user_id, p_username, p_name, p_phone_number, p_email, p_role, p_note);

  if p_role = 'staff' and p_account_ids is not null then
    perform private.replace_account_access(p_user_id, p_account_ids);
  end if;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
end;
$$;

create function public.admin_update_profile(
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
  v_current public.profiles;
begin
  perform private.use_manager_actor(p_actor);
  perform private.assert_profile_fields(p_username, p_name, p_phone_number, p_email, p_role, p_note);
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
     set username = p_username, name = p_name, phone_number = p_phone_number,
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

create function public.admin_set_active(p_actor uuid, p_user_id uuid, p_active boolean)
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

  select * into v_current from public.profiles p where p.user_id = p_user_id for update;
  if not found then
    raise exception 'not_editable';
  end if;

  if not p_active then
    if p_user_id = p_actor then
      raise exception 'self_change';
    end if;
    if v_current.role = 'manager' and v_current.is_active and not exists (
      select 1 from public.profiles p where p.role = 'manager' and p.is_active and p.user_id <> p_user_id
    ) then
      raise exception 'last_manager';
    end if;
  end if;

  update public.profiles set is_active = p_active where user_id = p_user_id;
  return private.profile_admin_json(p_user_id);
end;
$$;

create function public.admin_clear_password_changed(p_actor uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.use_manager_actor(p_actor);
  update public.profiles set password_changed_at = null where user_id = p_user_id;
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'list_users_admin', 'save_account', 'set_default_account', 'delete_account',
         'list_categories_admin', 'save_category', 'delete_category',
         'save_subcategory', 'delete_subcategory', 'reassign_entries', 'set_account_access',
         'admin_create_profile', 'admin_update_profile', 'admin_set_active', 'admin_clear_password_changed'
       )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.signature);
    if r.proname like 'admin\_%' then
      execute format('grant execute on function %s to service_role', r.signature);
    else
      execute format('grant execute on function %s to authenticated', r.signature);
    end if;
  end loop;
end;
$$;
