create function private.json_bool(p_json jsonb, p_key text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  return (p_json ->> p_key)::boolean;
exception when invalid_text_representation then
  raise exception 'invalid_text';
end;
$$;

create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not private.is_active_user() then
    raise exception 'inactive_user';
  end if;
  return v_uid;
end;
$$;

create function private.require_manager()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  if not private.is_manager() then
    raise exception 'forbidden';
  end if;
  return v_uid;
end;
$$;

create function private.assert_entry_date(p_date date, p_is_manager boolean)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_date is null then
    raise exception 'invalid_text';
  end if;
  if p_date > private.today_local() then
    raise exception 'future_date';
  end if;
  if not p_is_manager and p_date < private.staff_window_start() then
    raise exception 'outside_window';
  end if;
end;
$$;

create function private.assert_account(p_account_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.can_use_account(p_account_id) then
    raise exception 'account_not_allowed';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account_id and a.is_active) then
    raise exception 'inactive_reference';
  end if;
end;
$$;

create function private.assert_destination_account(p_account_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not exists (select 1 from public.accounts a where a.id = p_account_id and a.is_active) then
    raise exception 'inactive_reference';
  end if;
end;
$$;

create function private.assert_category(p_kind text, p_category_id uuid, p_subcategory_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_category record;
  v_subcategory record;
begin
  select c.kind, c.is_active into v_category from public.categories c where c.id = p_category_id;
  if not found or v_category.kind <> p_kind then
    raise exception 'invalid_category';
  end if;

  select s.is_active, s.code into v_subcategory
    from public.subcategories s
   where s.id = p_subcategory_id and s.category_id = p_category_id;
  if not found or coalesce(v_subcategory.code, '') = 'IN_OUT' then
    raise exception 'invalid_category';
  end if;

  if not v_category.is_active or not v_subcategory.is_active then
    raise exception 'inactive_reference';
  end if;
end;
$$;

create function private.lock_entry(p_kind text, p_id uuid)
returns table (
  id uuid,
  version integer,
  created_by uuid,
  created_at timestamptz,
  entry_date date,
  account_id uuid,
  counter_account_id uuid,
  is_in_out_total boolean,
  voided_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_kind = 'inflow' then
    return query
      select i.id, i.version, i.created_by, i.created_at, i.entry_date, i.account_id,
             null::uuid, i.is_in_out_total, i.voided_at
        from public.inflows i where i.id = p_id for update;
  elsif p_kind = 'outflow' then
    return query
      select o.id, o.version, o.created_by, o.created_at, o.entry_date, o.account_id,
             null::uuid, false, o.voided_at
        from public.outflows o where o.id = p_id for update;
  elsif p_kind = 'transfer' then
    return query
      select t.id, t.version, t.created_by, t.created_at, t.entry_date, t.source_account_id,
             t.destination_account_id, false, t.voided_at
        from public.transfers t where t.id = p_id for update;
  else
    raise exception 'invalid_text';
  end if;
end;
$$;

-- Locks the entry and enforces who may change it. Staff: own entry created today (WIB) that they can still see.
create function private.prepare_modify(
  p_kind text,
  p_id uuid,
  p_expected_version integer,
  p_uid uuid,
  p_is_manager boolean,
  p_for text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
begin
  select * into e from private.lock_entry(p_kind, p_id);
  if not found or e.is_in_out_total then
    raise exception 'not_editable';
  end if;

  if not p_is_manager and (
    e.created_by is distinct from p_uid
    or (e.created_at at time zone private.app_timezone())::date <> private.today_local()
    or e.entry_date < private.staff_window_start()
    or not private.can_use_account(e.account_id)
  ) then
    raise exception 'not_editable';
  end if;

  if p_for = 'restore' then
    if e.voided_at is null then
      raise exception 'not_editable';
    end if;
  elsif e.voided_at is not null then
    raise exception 'already_voided';
  end if;

  if p_expected_version is distinct from e.version then
    raise exception 'version_conflict';
  end if;
end;
$$;

create function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_profile record;
  v_accounts jsonb;
begin
  select p.username, p.name, p.role, p.password_changed_at
    into v_profile
    from public.profiles p where p.user_id = v_uid;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('id', a.id, 'name', a.name, 'is_default', a.is_default)
             order by a.sort_order, lower(a.name)
           ),
           '[]'::jsonb
         )
    into v_accounts
    from public.accounts a
   where a.is_active and private.can_use_account(a.id);

  return jsonb_build_object(
    'user_id', v_uid,
    'username', v_profile.username,
    'name', v_profile.name,
    'role', v_profile.role,
    'password_change_recommended', v_profile.password_changed_at is null,
    'today', private.today_local(),
    'window_start', private.staff_window_start(),
    'accounts', v_accounts
  );
end;
$$;

create function public.mark_password_changed()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  update public.profiles set password_changed_at = now() where user_id = v_uid;
end;
$$;

create function public.get_reference_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();

  return jsonb_build_object(
    'accounts', (
      select coalesce(
               jsonb_agg(
                 jsonb_build_object(
                   'id', a.id,
                   'name', a.name,
                   'is_default', a.is_default,
                   'can_use', private.can_use_account(a.id)
                 )
                 order by a.sort_order, lower(a.name)
               ),
               '[]'::jsonb
             )
        from public.accounts a
       where a.is_active
    ),
    'categories', (
      select coalesce(
               jsonb_agg(
                 jsonb_build_object(
                   'id', c.id,
                   'kind', c.kind,
                   'name', c.name,
                   'code', c.code,
                   'subcategories', (
                     select coalesce(
                              jsonb_agg(
                                jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code)
                                order by s.sort_order, lower(s.name)
                              ),
                              '[]'::jsonb
                            )
                       from public.subcategories s
                      where s.category_id = c.id and s.is_active and coalesce(s.code, '') <> 'IN_OUT'
                   )
                 )
                 order by c.kind, c.sort_order, lower(c.name)
               ),
               '[]'::jsonb
             )
        from public.categories c
       where c.is_active
    )
  );
end;
$$;

create function public.create_inflow(
  p_id uuid,
  p_entry_date date,
  p_account_id uuid,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_amount bigint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.inflows;
begin
  if p_id is null then
    raise exception 'invalid_text';
  end if;

  select * into v_row from public.inflows i where i.id = p_id;
  if found then
    if v_row.created_by is not distinct from v_uid then
      return to_jsonb(v_row);
    end if;
    raise exception 'duplicate_id';
  end if;

  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  perform private.assert_category('inflow', p_category_id, p_subcategory_id);
  perform private.assert_amount(p_amount);

  begin
    insert into public.inflows (id, entry_date, account_id, category_id, subcategory_id, amount, note)
    values (p_id, p_entry_date, p_account_id, p_category_id, p_subcategory_id, p_amount, v_note)
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.inflows i where i.id = p_id;
    if not found or v_row.created_by is distinct from v_uid then
      raise exception 'duplicate_id';
    end if;
  end;

  return to_jsonb(v_row);
end;
$$;

create function public.create_outflow(
  p_id uuid,
  p_entry_date date,
  p_account_id uuid,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_amount bigint,
  p_note text default null,
  p_is_in_out boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.outflows;
begin
  if p_id is null then
    raise exception 'invalid_text';
  end if;

  select * into v_row from public.outflows o where o.id = p_id;
  if found then
    if v_row.created_by is not distinct from v_uid then
      return to_jsonb(v_row);
    end if;
    raise exception 'duplicate_id';
  end if;

  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  perform private.assert_category('outflow', p_category_id, p_subcategory_id);
  perform private.assert_amount(p_amount);

  begin
    insert into public.outflows (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out)
    values (p_id, p_entry_date, p_account_id, p_category_id, p_subcategory_id, p_amount, v_note,
            coalesce(p_is_in_out, false))
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.outflows o where o.id = p_id;
    if not found or v_row.created_by is distinct from v_uid then
      raise exception 'duplicate_id';
    end if;
  end;

  return to_jsonb(v_row);
end;
$$;

create function public.create_transfer(
  p_id uuid,
  p_entry_date date,
  p_source_account_id uuid,
  p_destination_account_id uuid,
  p_amount bigint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.transfers;
begin
  if p_id is null then
    raise exception 'invalid_text';
  end if;

  select * into v_row from public.transfers t where t.id = p_id;
  if found then
    if v_row.created_by is not distinct from v_uid then
      return to_jsonb(v_row) || jsonb_build_object('kind', 'transfer');
    end if;
    raise exception 'duplicate_id';
  end if;

  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_source_account_id);
  perform private.assert_destination_account(p_destination_account_id);
  if p_source_account_id = p_destination_account_id then
    raise exception 'same_account';
  end if;
  perform private.assert_amount(p_amount);

  begin
    insert into public.transfers (id, entry_date, source_account_id, destination_account_id, amount, note)
    values (p_id, p_entry_date, p_source_account_id, p_destination_account_id, p_amount, v_note)
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.transfers t where t.id = p_id;
    if not found or v_row.created_by is distinct from v_uid then
      raise exception 'duplicate_id';
    end if;
  end;

  return to_jsonb(v_row) || jsonb_build_object('kind', 'transfer');
end;
$$;

create function public.update_inflow(
  p_id uuid,
  p_expected_version integer,
  p_entry_date date,
  p_account_id uuid,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_amount bigint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.inflows;
begin
  perform private.prepare_modify('inflow', p_id, p_expected_version, v_uid, v_manager, 'edit');
  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  perform private.assert_category('inflow', p_category_id, p_subcategory_id);
  perform private.assert_amount(p_amount);

  update public.inflows
     set entry_date = p_entry_date,
         account_id = p_account_id,
         category_id = p_category_id,
         subcategory_id = p_subcategory_id,
         amount = p_amount,
         note = v_note
   where id = p_id
   returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create function public.update_outflow(
  p_id uuid,
  p_expected_version integer,
  p_entry_date date,
  p_account_id uuid,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_amount bigint,
  p_note text default null,
  p_is_in_out boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.outflows;
begin
  perform private.prepare_modify('outflow', p_id, p_expected_version, v_uid, v_manager, 'edit');
  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  perform private.assert_category('outflow', p_category_id, p_subcategory_id);
  perform private.assert_amount(p_amount);

  update public.outflows
     set entry_date = p_entry_date,
         account_id = p_account_id,
         category_id = p_category_id,
         subcategory_id = p_subcategory_id,
         amount = p_amount,
         note = v_note,
         is_in_out = coalesce(p_is_in_out, false)
   where id = p_id
   returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create function public.update_transfer(
  p_id uuid,
  p_expected_version integer,
  p_entry_date date,
  p_source_account_id uuid,
  p_destination_account_id uuid,
  p_amount bigint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_note text := private.clean_text(p_note, 500);
  v_row public.transfers;
begin
  perform private.prepare_modify('transfer', p_id, p_expected_version, v_uid, v_manager, 'edit');
  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_source_account_id);
  perform private.assert_destination_account(p_destination_account_id);
  if p_source_account_id = p_destination_account_id then
    raise exception 'same_account';
  end if;
  perform private.assert_amount(p_amount);

  update public.transfers
     set entry_date = p_entry_date,
         source_account_id = p_source_account_id,
         destination_account_id = p_destination_account_id,
         amount = p_amount,
         note = v_note
   where id = p_id
   returning * into v_row;

  return to_jsonb(v_row) || jsonb_build_object('kind', 'transfer');
end;
$$;

create function public.void_entry(p_kind text, p_id uuid, p_expected_version integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_reason text := private.clean_text(p_reason, 500, true);
  v_result jsonb;
begin
  perform private.prepare_modify(p_kind, p_id, p_expected_version, v_uid, v_manager, 'edit');

  if p_kind = 'inflow' then
    update public.inflows t
       set voided_at = now(), voided_by = v_uid, void_reason = v_reason
     where t.id = p_id
     returning to_jsonb(t) into v_result;
  elsif p_kind = 'outflow' then
    update public.outflows t
       set voided_at = now(), voided_by = v_uid, void_reason = v_reason
     where t.id = p_id
     returning to_jsonb(t) into v_result;
  else
    update public.transfers t
       set voided_at = now(), voided_by = v_uid, void_reason = v_reason
     where t.id = p_id
     returning to_jsonb(t) || jsonb_build_object('kind', 'transfer') into v_result;
  end if;

  return v_result;
end;
$$;

create function public.restore_entry(p_kind text, p_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
  v_result jsonb;
begin
  perform private.prepare_modify(p_kind, p_id, p_expected_version, v_uid, true, 'restore');

  if p_kind = 'inflow' then
    update public.inflows t
       set voided_at = null, voided_by = null, void_reason = null
     where t.id = p_id
     returning to_jsonb(t) into v_result;
  elsif p_kind = 'outflow' then
    update public.outflows t
       set voided_at = null, voided_by = null, void_reason = null
     where t.id = p_id
     returning to_jsonb(t) into v_result;
  else
    update public.transfers t
       set voided_at = null, voided_by = null, void_reason = null
     where t.id = p_id
     returning to_jsonb(t) || jsonb_build_object('kind', 'transfer') into v_result;
  end if;

  return v_result;
end;
$$;

-- Validates the proposed edit against the current entry and, when p_apply is set, writes it.
create function private.merge_changes(
  p_kind text,
  p_entry_id uuid,
  p_changes jsonb,
  p_is_manager boolean,
  p_apply boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed text[];
  v_in public.inflows;
  v_out public.outflows;
  v_tr public.transfers;
  v_date date;
  v_account uuid;
  v_account_2 uuid;
  v_category uuid;
  v_subcategory uuid;
  v_amount bigint;
  v_note text;
  v_in_out boolean;
begin
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb then
    raise exception 'invalid_text';
  end if;

  v_allowed := case p_kind
    when 'inflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note']
    when 'outflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note', 'is_in_out']
    else array['entry_date', 'source_account_id', 'destination_account_id', 'amount', 'note']
  end;
  if exists (select 1 from jsonb_object_keys(p_changes) as k where k <> all (v_allowed)) then
    raise exception 'invalid_text';
  end if;

  if p_kind = 'transfer' then
    select * into v_tr from public.transfers t where t.id = p_entry_id;
    v_date := case when p_changes ? 'entry_date' then private.json_date(p_changes, 'entry_date') else v_tr.entry_date end;
    v_account := case when p_changes ? 'source_account_id' then private.json_uuid(p_changes, 'source_account_id') else v_tr.source_account_id end;
    v_account_2 := case when p_changes ? 'destination_account_id' then private.json_uuid(p_changes, 'destination_account_id') else v_tr.destination_account_id end;
    v_amount := case when p_changes ? 'amount' then private.json_amount(p_changes, 'amount') else v_tr.amount end;
    v_note := case when p_changes ? 'note' then private.clean_text(p_changes ->> 'note', 500) else v_tr.note end;

    perform private.assert_entry_date(v_date, p_is_manager);
    perform private.assert_account(v_account);
    perform private.assert_destination_account(v_account_2);
    if v_account = v_account_2 then
      raise exception 'same_account';
    end if;
    perform private.assert_amount(v_amount);
    if not p_apply and (v_date, v_account, v_account_2, v_amount, v_note)
         is not distinct from (v_tr.entry_date, v_tr.source_account_id, v_tr.destination_account_id, v_tr.amount, v_tr.note) then
      raise exception 'invalid_text';
    end if;

    if p_apply then
      update public.transfers
         set entry_date = v_date, source_account_id = v_account, destination_account_id = v_account_2,
             amount = v_amount, note = v_note
       where id = p_entry_id
       returning * into v_tr;
      return to_jsonb(v_tr) || jsonb_build_object('kind', 'transfer');
    end if;
    return null;
  end if;

  if p_kind = 'inflow' then
    select * into v_in from public.inflows i where i.id = p_entry_id;
    v_date := v_in.entry_date; v_account := v_in.account_id; v_category := v_in.category_id;
    v_subcategory := v_in.subcategory_id; v_amount := v_in.amount; v_note := v_in.note; v_in_out := false;
  else
    select * into v_out from public.outflows o where o.id = p_entry_id;
    v_date := v_out.entry_date; v_account := v_out.account_id; v_category := v_out.category_id;
    v_subcategory := v_out.subcategory_id; v_amount := v_out.amount; v_note := v_out.note; v_in_out := v_out.is_in_out;
  end if;

  if p_changes ? 'entry_date' then v_date := private.json_date(p_changes, 'entry_date'); end if;
  if p_changes ? 'account_id' then v_account := private.json_uuid(p_changes, 'account_id'); end if;
  if p_changes ? 'category_id' then v_category := private.json_uuid(p_changes, 'category_id'); end if;
  if p_changes ? 'subcategory_id' then v_subcategory := private.json_uuid(p_changes, 'subcategory_id'); end if;
  if p_changes ? 'amount' then v_amount := private.json_amount(p_changes, 'amount'); end if;
  if p_changes ? 'note' then v_note := private.clean_text(p_changes ->> 'note', 500); end if;
  if p_kind = 'outflow' and p_changes ? 'is_in_out' then v_in_out := coalesce(private.json_bool(p_changes, 'is_in_out'), false); end if;

  perform private.assert_entry_date(v_date, p_is_manager);
  perform private.assert_account(v_account);
  perform private.assert_category(p_kind, v_category, v_subcategory);
  perform private.assert_amount(v_amount);

  if p_kind = 'inflow' then
    if not p_apply and (v_date, v_account, v_category, v_subcategory, v_amount, v_note)
         is not distinct from (v_in.entry_date, v_in.account_id, v_in.category_id, v_in.subcategory_id, v_in.amount, v_in.note) then
      raise exception 'invalid_text';
    end if;
    if p_apply then
      update public.inflows
         set entry_date = v_date, account_id = v_account, category_id = v_category,
             subcategory_id = v_subcategory, amount = v_amount, note = v_note
       where id = p_entry_id
       returning * into v_in;
      return to_jsonb(v_in);
    end if;
  else
    if not p_apply and (v_date, v_account, v_category, v_subcategory, v_amount, v_note, v_in_out)
         is not distinct from (v_out.entry_date, v_out.account_id, v_out.category_id, v_out.subcategory_id, v_out.amount, v_out.note, v_out.is_in_out) then
      raise exception 'invalid_text';
    end if;
    if p_apply then
      update public.outflows
         set entry_date = v_date, account_id = v_account, category_id = v_category,
             subcategory_id = v_subcategory, amount = v_amount, note = v_note, is_in_out = v_in_out
       where id = p_entry_id
       returning * into v_out;
      return to_jsonb(v_out);
    end if;
  end if;
  return null;
end;
$$;

create function public.submit_change_request(
  p_id uuid,
  p_entry_kind text,
  p_entry_id uuid,
  p_request_type text,
  p_proposed_changes jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_reason text := private.clean_text(p_reason, 500, true);
  v_changes jsonb;
  v_existing public.change_requests;
  v_row public.change_requests;
  e record;
begin
  if private.is_manager() then
    raise exception 'forbidden';
  end if;
  if p_id is null or p_entry_id is null
     or p_entry_kind is null or p_entry_kind not in ('inflow', 'outflow', 'transfer')
     or p_request_type is null or p_request_type not in ('edit', 'void') then
    raise exception 'invalid_text';
  end if;

  select * into v_existing from public.change_requests r where r.id = p_id;
  if found then
    if v_existing.requested_by = v_uid then
      return to_jsonb(v_existing);
    end if;
    raise exception 'duplicate_id';
  end if;

  select * into e from private.lock_entry(p_entry_kind, p_entry_id);
  if not found
     or e.is_in_out_total
     or e.created_by is distinct from v_uid
     or e.entry_date < private.staff_window_start()
     or not private.can_use_account(e.account_id) then
    raise exception 'not_editable';
  end if;
  -- Entries created today are changed directly, not through a request.
  if (e.created_at at time zone private.app_timezone())::date >= private.today_local() then
    raise exception 'forbidden';
  end if;
  if e.voided_at is not null then
    raise exception 'already_voided';
  end if;
  if exists (
    select 1 from public.change_requests r
    where r.entry_kind = p_entry_kind and r.entry_id = p_entry_id and r.status = 'pending'
  ) then
    raise exception 'request_pending';
  end if;

  if p_request_type = 'edit' then
    v_changes := p_proposed_changes;
    perform private.merge_changes(p_entry_kind, p_entry_id, v_changes, false, false);
  end if;

  begin
    insert into public.change_requests (id, entry_kind, entry_id, request_type, proposed_changes, reason, entry_version, requested_by)
    values (p_id, p_entry_kind, p_entry_id, p_request_type, v_changes, v_reason, e.version, v_uid)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'request_pending';
  end;

  return to_jsonb(v_row);
end;
$$;

create function public.cancel_change_request(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_row public.change_requests;
begin
  select * into v_row from public.change_requests r where r.id = p_id for update;
  if not found or v_row.requested_by <> v_uid or v_row.status <> 'pending' then
    raise exception 'not_editable';
  end if;

  update public.change_requests
     set status = 'cancelled', decided_by = v_uid, decided_at = now()
   where id = p_id
   returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create function public.decide_change_request(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
  v_note text := private.clean_text(p_note, 500);
  v_req public.change_requests;
  v_entry jsonb;
  e record;
begin
  select * into v_req from public.change_requests r where r.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  -- Staleness is recorded by a trigger when the entry version changes, so a decision on a stale request can only be refused.
  if v_req.status = 'stale' then
    raise exception 'request_stale';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'not_editable';
  end if;

  if not coalesce(p_approve, false) then
    update public.change_requests
       set status = 'rejected', decided_by = v_uid, decided_at = now(), decision_note = v_note
     where id = p_id
     returning * into v_req;
    return jsonb_build_object('request', to_jsonb(v_req), 'entry', null);
  end if;

  select * into e from private.lock_entry(v_req.entry_kind, v_req.entry_id);
  if not found then
    raise exception 'not_editable';
  end if;
  if e.version <> v_req.entry_version then
    raise exception 'request_stale';
  end if;
  if e.voided_at is not null then
    raise exception 'already_voided';
  end if;

  update public.change_requests
     set status = 'approved', decided_by = v_uid, decided_at = now(), decision_note = v_note
   where id = p_id
   returning * into v_req;

  if v_req.request_type = 'void' then
    if v_req.entry_kind = 'inflow' then
      update public.inflows t
         set voided_at = now(), voided_by = v_uid, void_reason = v_req.reason
       where t.id = v_req.entry_id
       returning to_jsonb(t) into v_entry;
    elsif v_req.entry_kind = 'outflow' then
      update public.outflows t
         set voided_at = now(), voided_by = v_uid, void_reason = v_req.reason
       where t.id = v_req.entry_id
       returning to_jsonb(t) into v_entry;
    else
      update public.transfers t
         set voided_at = now(), voided_by = v_uid, void_reason = v_req.reason
       where t.id = v_req.entry_id
       returning to_jsonb(t) || jsonb_build_object('kind', 'transfer') into v_entry;
    end if;
  else
    v_entry := private.merge_changes(v_req.entry_kind, v_req.entry_id, v_req.proposed_changes, true, true);
  end if;

  return jsonb_build_object('request', to_jsonb(v_req), 'entry', v_entry);
end;
$$;

create function public.get_entry_history(p_kind text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_table text := case p_kind
    when 'inflow' then 'inflows'
    when 'outflow' then 'outflows'
    when 'transfer' then 'transfers'
  end;
begin
  perform private.require_manager();
  if v_table is null then
    raise exception 'invalid_text';
  end if;

  return (
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', l.id,
                 'action', l.action,
                 'changed_at', l.changed_at,
                 'changed_by', l.changed_by,
                 'changed_by_name', p.name,
                 'old_data', l.old_data,
                 'new_data', l.new_data
               )
               order by l.changed_at desc, l.id desc
             ),
             '[]'::jsonb
           )
      from private.audit_log l
      left join public.profiles p on p.user_id = l.changed_by
     where l.table_name = v_table and l.row_id = p_id::text
  );
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'get_my_context', 'mark_password_changed', 'get_reference_data',
         'create_inflow', 'create_outflow', 'create_transfer',
         'update_inflow', 'update_outflow', 'update_transfer',
         'void_entry', 'restore_entry',
         'submit_change_request', 'cancel_change_request', 'decide_change_request',
         'get_entry_history'
       )
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end;
$$;
