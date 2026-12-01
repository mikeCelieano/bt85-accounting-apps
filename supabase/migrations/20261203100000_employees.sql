-- Employees are names, not logins; an outflow rincian marked per_employee asks which employee the money was for.
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  note text,
  profile_id uuid references public.profiles (user_id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint employees_name_length check (char_length(name) between 1 and 100 and name = btrim(name)),
  constraint employees_note_length check (note is null or char_length(note) <= 500)
);

create unique index employees_name_key on public.employees (lower(name));
create unique index employees_profile_key on public.employees (profile_id) where profile_id is not null;
create index employees_created_by_idx on public.employees (created_by);

create trigger employees_set_audit_fields
  before insert or update on public.employees
  for each row execute function private.set_audit_fields();
create trigger employees_audit_log
  after insert or update or delete on public.employees
  for each row execute function private.audit_row('id');

alter table public.employees enable row level security;

-- Names stay readable for every active user, inactive employees included, so old ledger rows keep their name.
create policy employees_select on public.employees
  for select to authenticated
  using ((select private.is_active_user()));
grant select (id, name) on public.employees to authenticated;

alter table public.subcategories add column per_employee boolean not null default false;
alter table public.outflows add column employee_id uuid references public.employees (id);
create index outflows_employee_idx on public.outflows (employee_id) where employee_id is not null;

create function private.employee_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'note', e.note,
    'profile_id', e.profile_id,
    'profile_username', p.username,
    'profile_name', p.name,
    'is_active', e.is_active,
    'version', e.version,
    'in_use', exists (select 1 from public.outflows o where o.employee_id = e.id)
  )
  from public.employees e
  left join public.profiles p on p.user_id = e.profile_id
  where e.id = p_id
$$;

create function public.list_employees_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return (
    select coalesce(jsonb_agg(private.employee_json(e.id) order by lower(e.name), e.id), '[]'::jsonb)
      from public.employees e
  );
end;
$$;

create function public.save_employee(
  p_id uuid,
  p_expected_version integer,
  p_name text,
  p_note text default null,
  p_profile_id uuid default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_note text;
  v_current public.employees;
  v_id uuid;
  v_constraint text;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 100, true);
  v_note := private.clean_text(p_note, 500);

  if p_id is not null then
    select * into v_current from public.employees e where e.id = p_id for update;
    if not found then
      raise exception 'not_editable';
    end if;
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;
  end if;

  if p_profile_id is not null
     and p_profile_id is distinct from v_current.profile_id
     and not exists (
       select 1 from public.profiles p where p.user_id = p_profile_id and p.is_active and p.deleted_at is null
     ) then
    raise exception 'inactive_reference';
  end if;

  if p_id is null then
    insert into public.employees (name, note, profile_id, is_active)
    values (v_name, v_note, p_profile_id, coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.employees
       set name = v_name,
           note = v_note,
           profile_id = p_profile_id,
           is_active = coalesce(p_is_active, v_current.is_active)
     where id = p_id;
    v_id := p_id;
  end if;

  return private.employee_json(v_id);
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  raise exception '%', case when v_constraint = 'employees_profile_key' then 'already_linked' else 'duplicate_name' end;
end;
$$;

create function public.delete_employee(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  perform 1 from public.employees e where e.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if exists (select 1 from public.outflows o where o.employee_id = p_id) then
    raise exception 'in_use';
  end if;
  delete from public.employees where id = p_id;
end;
$$;

-- The employee a per_employee rincian asks for; any other rincian never keeps one.
-- An employee deactivated since the entry was written may stay on that entry.
create function private.assert_employee(p_subcategory_id uuid, p_employee_id uuid, p_current_employee_id uuid default null)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if not coalesce((select s.per_employee from public.subcategories s where s.id = p_subcategory_id), false) then
    return null;
  end if;
  if p_employee_id is null then
    raise exception 'employee_required';
  end if;
  if not exists (
    select 1 from public.employees e
     where e.id = p_employee_id and (e.is_active or e.id is not distinct from p_current_employee_id)
  ) then
    raise exception 'inactive_reference';
  end if;
  return p_employee_id;
end;
$$;

create or replace function private.guard_subcategories()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- The auto-created Lainnya row may go only together with its category.
    if old.is_system and exists (select 1 from public.categories c where c.id = old.category_id) then
      raise exception 'system_row';
    end if;
    return old;
  end if;

  if new.code = 'IN_OUT' and not exists (
    select 1 from public.categories c where c.id = new.category_id and c.code = 'REVENUE'
  ) then
    raise exception 'invalid_category';
  end if;

  if new.per_employee then
    if new.is_system then
      raise exception 'system_row';
    end if;
    if not exists (select 1 from public.categories c where c.id = new.category_id and c.kind = 'outflow') then
      raise exception 'invalid_category';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.code is distinct from old.code or new.is_system is distinct from old.is_system then
      raise exception 'system_row';
    end if;
    if new.category_id is distinct from old.category_id then
      raise exception '%', case when old.is_system then 'system_row' else 'invalid_category' end;
    end if;
    if old.is_system and not new.is_active then
      raise exception 'system_row';
    end if;
  end if;
  return new;
end;
$$;

drop function public.save_subcategory(uuid, integer, uuid, text, boolean, integer);

create or replace function public.save_subcategory(p_id uuid, p_expected_version integer, p_category_id uuid, p_name text, p_is_active boolean default true, p_sort_order integer default null::integer, p_per_employee boolean default null::boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_kind text;
  v_current public.subcategories;
  v_row public.subcategories;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 60, true);
  select c.kind into v_kind from public.categories c where c.id = p_category_id;
  if not found then
    raise exception 'invalid_category';
  end if;
  if coalesce(p_per_employee, false) and v_kind <> 'outflow' then
    raise exception 'invalid_category';
  end if;

  if p_id is null then
    insert into public.subcategories (category_id, name, is_active, sort_order, per_employee)
    values (
      p_category_id,
      v_name,
      coalesce(p_is_active, true),
      coalesce(
        p_sort_order,
        (select coalesce(max(s.sort_order), 0) + 10
           from public.subcategories s
          where s.category_id = p_category_id and not s.is_system)
      ),
      coalesce(p_per_employee, false)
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
    if p_per_employee is true and v_current.is_system then
      raise exception 'system_row';
    end if;

    update public.subcategories
       set name = v_name,
           is_active = coalesce(p_is_active, v_current.is_active),
           sort_order = coalesce(p_sort_order, v_current.sort_order),
           per_employee = coalesce(p_per_employee, v_current.per_employee)
     where id = p_id
     returning * into v_row;
  end if;

  return to_jsonb(v_row);
exception when unique_violation then
  raise exception 'duplicate_name';
end;
$$;

create or replace function public.list_categories_admin()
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
                                'per_employee', s.per_employee,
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

create or replace function public.get_reference_data()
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
                                jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'per_employee', s.per_employee)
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
    ),
    'employees', (
      select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by lower(e.name), e.id), '[]'::jsonb)
        from public.employees e
       where e.is_active
    )
  );
end;
$$;

drop function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean);

create or replace function public.create_outflow(p_id uuid, p_entry_date date, p_account_id uuid, p_category_id uuid, p_subcategory_id uuid, p_amount bigint, p_note text default null::text, p_is_in_out boolean default false, p_employee_id uuid default null::uuid)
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
  v_employee uuid;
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
  v_employee := private.assert_employee(p_subcategory_id, p_employee_id);
  perform private.assert_amount(p_amount);

  begin
    insert into public.outflows (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out, employee_id)
    values (p_id, p_entry_date, p_account_id, p_category_id, p_subcategory_id, p_amount, v_note,
            coalesce(p_is_in_out, false), v_employee)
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

drop function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean);

create or replace function public.update_outflow(p_id uuid, p_expected_version integer, p_entry_date date, p_account_id uuid, p_category_id uuid, p_subcategory_id uuid, p_amount bigint, p_note text default null::text, p_is_in_out boolean default false, p_employee_id uuid default null::uuid)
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
  v_employee uuid;
begin
  perform private.prepare_modify('outflow', p_id, p_expected_version, v_uid, v_manager, 'edit');
  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  perform private.assert_category('outflow', p_category_id, p_subcategory_id);
  v_employee := private.assert_employee(p_subcategory_id, p_employee_id, (select o.employee_id from public.outflows o where o.id = p_id));
  perform private.assert_amount(p_amount);

  update public.outflows
     set entry_date = p_entry_date,
         account_id = p_account_id,
         category_id = p_category_id,
         subcategory_id = p_subcategory_id,
         amount = p_amount,
         note = v_note,
         is_in_out = coalesce(p_is_in_out, false),
         employee_id = v_employee
   where id = p_id
   returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function private.check_proposed_entry(p_kind text, p_payload jsonb, p_for_approval boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_required text[];
  v_allowed text[];
  v_id uuid;
  v_date date;
  v_account uuid;
  v_account_2 uuid;
  v_category uuid;
  v_subcategory uuid;
  v_amount bigint;
  v_note text;
  v_in_out boolean;
  v_employee uuid;
begin
  if p_kind is null or p_kind not in ('inflow', 'outflow', 'transfer')
     or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'invalid_text';
  end if;

  v_required := case p_kind
    when 'transfer' then array['id', 'entry_date', 'source_account_id', 'destination_account_id', 'amount']
    else array['id', 'entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount']
  end;
  v_allowed := v_required || case p_kind when 'outflow' then array['note', 'is_in_out', 'employee_id'] else array['note'] end;
  if exists (select 1 from jsonb_object_keys(p_payload) as k where k <> all (v_allowed))
     or exists (select 1 from unnest(v_required) as k where p_payload ->> k is null) then
    raise exception 'invalid_text';
  end if;

  v_id := private.json_uuid(p_payload, 'id');
  v_date := private.json_date(p_payload, 'entry_date');
  v_amount := private.json_amount(p_payload, 'amount');
  v_note := private.clean_text(p_payload ->> 'note', 500);
  v_in_out := p_kind = 'outflow' and coalesce(private.json_bool(p_payload, 'is_in_out'), false);

  if p_for_approval then
    perform private.assert_entry_date(v_date, true);
  elsif v_date > private.today_local() then
    raise exception 'future_date';
  elsif v_date = private.today_local() then
    raise exception 'date_is_today';
  elsif v_date < private.staff_window_start() then
    raise exception 'outside_window';
  end if;

  if p_kind = 'transfer' then
    v_account := private.json_uuid(p_payload, 'source_account_id');
    v_account_2 := private.json_uuid(p_payload, 'destination_account_id');
    perform private.assert_account(v_account);
    perform private.assert_destination_account(v_account_2);
    if v_account = v_account_2 then
      raise exception 'same_account';
    end if;
  else
    v_account := private.json_uuid(p_payload, 'account_id');
    v_category := private.json_uuid(p_payload, 'category_id');
    v_subcategory := private.json_uuid(p_payload, 'subcategory_id');
    perform private.assert_account(v_account);
    perform private.assert_category(p_kind, v_category, v_subcategory);
    if p_kind = 'outflow' then
      v_employee := private.assert_employee(v_subcategory, private.json_uuid(p_payload, 'employee_id'));
    end if;
  end if;
  perform private.assert_amount(v_amount);

  if p_kind = 'inflow' then
    if exists (select 1 from public.inflows t where t.id = v_id) then
      raise exception 'duplicate_id';
    end if;
    return jsonb_build_object('id', v_id, 'entry_date', v_date, 'account_id', v_account,
                              'category_id', v_category, 'subcategory_id', v_subcategory,
                              'amount', v_amount, 'note', v_note);
  elsif p_kind = 'outflow' then
    if exists (select 1 from public.outflows t where t.id = v_id) then
      raise exception 'duplicate_id';
    end if;
    return jsonb_build_object('id', v_id, 'entry_date', v_date, 'account_id', v_account,
                              'category_id', v_category, 'subcategory_id', v_subcategory,
                              'amount', v_amount, 'note', v_note, 'is_in_out', v_in_out,
                              'employee_id', v_employee);
  end if;

  if exists (select 1 from public.transfers t where t.id = v_id) then
    raise exception 'duplicate_id';
  end if;
  return jsonb_build_object('id', v_id, 'entry_date', v_date, 'source_account_id', v_account,
                            'destination_account_id', v_account_2, 'amount', v_amount, 'note', v_note);
end;
$$;

create or replace function private.insert_proposed_entry(p_kind text, p_payload jsonb, p_author uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  perform set_config('app.created_by', p_author::text, true);

  if p_kind = 'inflow' then
    insert into public.inflows as t (id, entry_date, account_id, category_id, subcategory_id, amount, note)
    values ((p_payload ->> 'id')::uuid, (p_payload ->> 'entry_date')::date, (p_payload ->> 'account_id')::uuid,
            (p_payload ->> 'category_id')::uuid, (p_payload ->> 'subcategory_id')::uuid,
            (p_payload ->> 'amount')::bigint, p_payload ->> 'note')
    returning to_jsonb(t) into v_row;
  elsif p_kind = 'outflow' then
    insert into public.outflows as t (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out, employee_id)
    values ((p_payload ->> 'id')::uuid, (p_payload ->> 'entry_date')::date, (p_payload ->> 'account_id')::uuid,
            (p_payload ->> 'category_id')::uuid, (p_payload ->> 'subcategory_id')::uuid,
            (p_payload ->> 'amount')::bigint, p_payload ->> 'note', (p_payload ->> 'is_in_out')::boolean,
            (p_payload ->> 'employee_id')::uuid)
    returning to_jsonb(t) into v_row;
  else
    insert into public.transfers as t (id, entry_date, source_account_id, destination_account_id, amount, note)
    values ((p_payload ->> 'id')::uuid, (p_payload ->> 'entry_date')::date, (p_payload ->> 'source_account_id')::uuid,
            (p_payload ->> 'destination_account_id')::uuid, (p_payload ->> 'amount')::bigint, p_payload ->> 'note')
    returning to_jsonb(t) || jsonb_build_object('kind', 'transfer') into v_row;
  end if;

  perform set_config('app.created_by', '', true);
  return v_row;
end;
$$;

create or replace function private.merge_changes(p_kind text, p_entry_id uuid, p_changes jsonb, p_is_manager boolean, p_apply boolean)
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
  v_employee uuid;
begin
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb then
    raise exception 'invalid_text';
  end if;

  v_allowed := case p_kind
    when 'inflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note']
    when 'outflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note', 'is_in_out', 'employee_id']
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

    perform private.assert_request_date(v_date, p_is_manager);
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
    v_employee := v_out.employee_id;
  end if;

  if p_changes ? 'entry_date' then v_date := private.json_date(p_changes, 'entry_date'); end if;
  if p_changes ? 'account_id' then v_account := private.json_uuid(p_changes, 'account_id'); end if;
  if p_changes ? 'category_id' then v_category := private.json_uuid(p_changes, 'category_id'); end if;
  if p_changes ? 'subcategory_id' then v_subcategory := private.json_uuid(p_changes, 'subcategory_id'); end if;
  if p_changes ? 'amount' then v_amount := private.json_amount(p_changes, 'amount'); end if;
  if p_changes ? 'note' then v_note := private.clean_text(p_changes ->> 'note', 500); end if;
  if p_kind = 'outflow' and p_changes ? 'employee_id' then v_employee := private.json_uuid(p_changes, 'employee_id'); end if;
  if p_kind = 'outflow' and p_changes ? 'is_in_out' then v_in_out := coalesce(private.json_bool(p_changes, 'is_in_out'), false); end if;

  perform private.assert_request_date(v_date, p_is_manager);
  perform private.assert_account(v_account);
  perform private.assert_category(p_kind, v_category, v_subcategory);
  if p_kind = 'outflow' then
    v_employee := private.assert_employee(v_subcategory, v_employee, v_out.employee_id);
  end if;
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
    if not p_apply and (v_date, v_account, v_category, v_subcategory, v_amount, v_note, v_in_out, v_employee)
         is not distinct from (v_out.entry_date, v_out.account_id, v_out.category_id, v_out.subcategory_id, v_out.amount, v_out.note, v_out.is_in_out, v_out.employee_id) then
      raise exception 'invalid_text';
    end if;
    if p_apply then
      update public.outflows
         set entry_date = v_date, account_id = v_account, category_id = v_category,
             subcategory_id = v_subcategory, amount = v_amount, note = v_note, is_in_out = v_in_out, employee_id = v_employee
       where id = p_entry_id
       returning * into v_out;
      return to_jsonb(v_out);
    end if;
  end if;
  return null;
end;
$$;

create or replace function public.get_cash_book(p_account_id uuid, p_from date, p_to date, p_include_voided boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_include_voided boolean := coalesce(p_include_voided, false);
  v_account public.accounts;
  v_opening bigint;
  v_total_in bigint;
  v_total_out bigint;
  v_rows jsonb;
begin
  perform private.assert_range(p_from, p_to);

  if not v_manager then
    if not private.can_use_account(p_account_id) then
      raise exception 'account_not_allowed';
    end if;
    if p_from < private.staff_window_start() then
      raise exception 'outside_window';
    end if;
  end if;

  select * into v_account from public.accounts a where a.id = p_account_id;
  if not found then
    raise exception 'inactive_reference';
  end if;

  select v_account.opening_balance + coalesce(sum(l.signed_amount), 0)
    into v_opening
    from reporting.ledger l
   where l.account_id = p_account_id and l.entry_date < p_from;

  select coalesce(sum(l.amount) filter (where l.signed_amount > 0), 0),
         coalesce(sum(l.amount) filter (where l.signed_amount < 0), 0)
    into v_total_in, v_total_out
    from reporting.ledger l
   where l.account_id = p_account_id and l.entry_date between p_from and p_to;

  with m as (
    select 'inflow'::text as kind, 'inflow'::text as movement, i.id, i.entry_date, i.sort_at, i.created_at,
           i.category_id, i.subcategory_id, null::uuid as counter_account_id, i.note,
           false as is_in_out, i.is_in_out_total, i.amount, i.amount as signed_amount,
           i.created_by, i.version, i.voided_at, i.void_reason, null::uuid as employee_id
      from public.inflows i
     where i.account_id = p_account_id and i.entry_date between p_from and p_to
       and (v_include_voided or i.voided_at is null)
    union all
    select 'outflow', 'outflow', o.id, o.entry_date, o.sort_at, o.created_at,
           o.category_id, o.subcategory_id, null::uuid, o.note,
           o.is_in_out, false, o.amount, -o.amount,
           o.created_by, o.version, o.voided_at, o.void_reason, o.employee_id
      from public.outflows o
     where o.account_id = p_account_id and o.entry_date between p_from and p_to
       and (v_include_voided or o.voided_at is null)
    union all
    select 'transfer', 'transfer_out', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.destination_account_id, t.note,
           false, false, t.amount, -t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason, null::uuid
      from public.transfers t
     where t.source_account_id = p_account_id and t.entry_date between p_from and p_to
       and (v_include_voided or t.voided_at is null)
    union all
    select 'transfer', 'transfer_in', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.source_account_id, t.note,
           false, false, t.amount, t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason, null::uuid
      from public.transfers t
     where t.destination_account_id = p_account_id and t.entry_date between p_from and p_to
       and (v_include_voided or t.voided_at is null)
  ),
  r as (
    select m.*,
           case when m.voided_at is null then
             v_opening + sum(case when m.voided_at is null then m.signed_amount else 0 end) over (
               order by m.entry_date, m.sort_at, m.id, m.movement
               rows between unbounded preceding and current row
             )
           end as balance
      from m
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'kind', r.kind,
               'movement', r.movement,
               'id', r.id,
               'entry_date', r.entry_date,
               'sort_at', r.sort_at,
               'created_at', r.created_at,
               'category_id', r.category_id,
               'category_name', c.name,
               'category_code', c.code,
               'report_group', c.report_group,
               'subcategory_id', r.subcategory_id,
               'subcategory_name', s.name,
               'subcategory_code', s.code,
               'sales_by', case when c.code = 'SALES_TO' then s.name end,
               'counter_account_id', r.counter_account_id,
               'counter_account_name', ca.name,
               'note', r.note,
               'is_in_out', r.is_in_out,
               'is_in_out_total', r.is_in_out_total,
               'inflow', case when r.signed_amount > 0 then r.amount end,
               'outflow', case when r.signed_amount < 0 then r.amount end,
               'balance', r.balance,
               'created_by', r.created_by,
               'created_by_name', p.name,
               'employee_id', r.employee_id,
               'employee_name', emp.name,
               'version', r.version,
               'has_pending_request', exists (
                 select 1 from public.change_requests q
                  where q.entry_kind = r.kind and q.entry_id = r.id and q.status = 'pending'
                    and (v_manager or q.requested_by = v_uid)
               ),
               'voided_at', r.voided_at,
               'void_reason', r.void_reason
             )
             order by r.entry_date, r.sort_at, r.id, r.movement
           ),
           '[]'::jsonb
         )
    into v_rows
    from r
    left join public.categories c on c.id = r.category_id
    left join public.subcategories s on s.id = r.subcategory_id
    left join public.accounts ca on ca.id = r.counter_account_id
    left join public.profiles p on p.user_id = r.created_by
    left join public.employees emp on emp.id = r.employee_id;

  return jsonb_build_object(
    'account', jsonb_build_object('id', v_account.id, 'name', v_account.name),
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'opening', v_opening,
    'total_in', v_total_in,
    'total_out', v_total_out,
    'closing', v_opening + v_total_in - v_total_out,
    'rows', v_rows
  );
end;
$$;

create or replace function public.get_full_backup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();

  return jsonb_build_object(
    'generated_at', now(),
    'timezone', private.app_timezone(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]'::jsonb) from public.profiles t),
    'accounts', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order, t.name), '[]'::jsonb) from public.accounts t),
    'account_access', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.account_access t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.kind, t.sort_order, t.name), '[]'::jsonb) from public.categories t),
    'subcategories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.category_id, t.sort_order, t.name), '[]'::jsonb) from public.subcategories t),
    'employees', (select coalesce(jsonb_agg(to_jsonb(t) order by lower(t.name), t.id), '[]'::jsonb) from public.employees t),
    'inflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.inflows t),
    'outflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.outflows t),
    'transfers', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.transfers t),
    'change_requests', (select coalesce(jsonb_agg(to_jsonb(t) order by t.requested_at), '[]'::jsonb) from public.change_requests t),
    'customers', (select coalesce(jsonb_agg(to_jsonb(t) order by lower(t.name), t.id), '[]'::jsonb) from public.customers t),
    'company_profile', (select coalesce(jsonb_agg(to_jsonb(t) - 'id' - 'logo_data_url'), '[]'::jsonb) from public.company_profile t),
    'invoices', (select coalesce(jsonb_agg(to_jsonb(t) order by t.invoice_date, t.number), '[]'::jsonb) from public.invoices t),
    'invoice_items', (
      select coalesce(jsonb_agg(to_jsonb(t) order by i.invoice_date, i.number, t.position), '[]'::jsonb)
        from public.invoice_items t
        join public.invoices i on i.id = t.invoice_id
    ),
    'audit_log', (
      select coalesce(
               jsonb_agg(
                 to_jsonb(t) || jsonb_build_object(
                   'old_data', t.old_data - 'image_data_url' - 'logo_data_url',
                   'new_data', t.new_data - 'image_data_url' - 'logo_data_url'
                 )
                 order by t.id
               ),
               '[]'::jsonb
             )
        from private.audit_log t
    )
  );
end;
$$;

create or replace function public.get_dashboard(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_prev_from date;
  v_prev_to date;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  v_days := p_to - p_from + 1;
  v_prev_to := p_from - 1;
  v_prev_from := p_from - v_days;

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'previous_period', jsonb_build_object('from', v_prev_from, 'to', v_prev_to),
    'kpis', jsonb_build_object(
      'current', private.period_kpis(p_from, p_to),
      'previous', private.period_kpis(v_prev_from, v_prev_to)
    ),
    'series', private.period_series(p_from, p_to),
    'breakdowns', private.period_breakdowns(p_from, p_to),
    'balances', private.balances_as_of(p_to),
    'by_employee', private.period_by_employee(p_from, p_to)
  );
end;
$$;

create or replace function public.admin_delete_profile(p_actor uuid, p_user_id uuid, p_expected_version integer default null::integer)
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
  update public.employees set profile_id = null where profile_id = p_user_id;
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

create or replace function public.admin_reset_data(p_actor uuid, p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed uuid[] := '{}';
begin
  if p_mode is null or p_mode not in ('transactions', 'full') then
    raise exception 'invalid_request';
  end if;
  if p_actor is null then
    raise exception 'forbidden';
  end if;
  perform private.use_manager_actor(p_actor);
  perform pg_advisory_xact_lock(hashtextextended('managers', 0));

  -- One statement, so the foreign keys between these tables are satisfied; row guards do not fire on truncate.
  if p_mode = 'full' then
    -- Outflows point at employees, so employees can only be emptied together with them.
    truncate table
      public.invoice_items, public.invoices, public.invoice_counters, public.customers,
      public.change_requests, public.inflows, public.outflows, public.transfers,
      public.account_access, public.accounts, public.employees;
  else
    truncate table
      public.invoice_items, public.invoices, public.invoice_counters, public.customers,
      public.change_requests, public.inflows, public.outflows, public.transfers,
      public.account_access, public.accounts;
  end if;

  delete from public.subcategories where not is_system;
  delete from public.categories where not is_system;

  if p_mode = 'full' then
    -- Park the changed names first: a swap between two system rows would otherwise hit the unique name index.
    update public.categories c
       set name = '~' || c.code
      from (values ('REVENUE', 'Pendapatan'), ('SALES_TO', 'Sales TO'), ('PURCHASE', 'Pembelian'), ('OPERATIONAL', 'Operasional')) as v (code, name)
     where c.code = v.code and c.name <> v.name;
    update public.subcategories s
       set name = '~' || s.code
      from (values ('OTHERS', 'Lainnya'), ('IN_OUT', 'In-Out')) as v (code, name)
     where s.code = v.code and s.name <> v.name;

    update public.categories c
       set name = v.name, sort_order = v.sort_order
      from (values ('REVENUE', 'Pendapatan', 10), ('SALES_TO', 'Sales TO', 20), ('PURCHASE', 'Pembelian', 10), ('OPERATIONAL', 'Operasional', 20)) as v (code, name, sort_order)
     where c.code = v.code and (c.name, c.sort_order) is distinct from (v.name, v.sort_order);
    update public.subcategories s
       set name = v.name, sort_order = v.sort_order
      from (values ('OTHERS', 'Lainnya', 1000), ('IN_OUT', 'In-Out', 900)) as v (code, name, sort_order)
     where s.code = v.code and (s.name, s.sort_order) is distinct from (v.name, v.sort_order);

    -- The explicit WHERE clauses keep these working under the API's safe-update setting.
    delete from public.manager_signatures where true;
    delete from public.company_profile where true;

    -- The audit-field triggers keep created_by, so the references to the accounts about to go are cleared with them off.
    alter table public.profiles disable trigger profiles_set_audit_fields;
    alter table public.categories disable trigger categories_set_audit_fields;
    alter table public.subcategories disable trigger subcategories_set_audit_fields;
    update public.profiles set created_by = null, updated_by = null where user_id = p_actor;
    update public.categories set created_by = null, updated_by = null where true;
    update public.subcategories set created_by = null, updated_by = null where true;
    alter table public.profiles enable trigger profiles_set_audit_fields;
    alter table public.categories enable trigger categories_set_audit_fields;
    alter table public.subcategories enable trigger subcategories_set_audit_fields;

    with gone as (delete from public.profiles where user_id <> p_actor returning user_id)
    select coalesce(array_agg(user_id), '{}') into v_removed from gone;
  end if;

  -- The audit log is append-only for everyone else; the guard is lifted only inside this transaction.
  alter table private.audit_log disable trigger audit_log_no_truncate;
  truncate table private.audit_log;
  alter table private.audit_log enable trigger audit_log_no_truncate;
  insert into private.audit_log (table_name, row_id, action, old_data, changed_by)
  values ('reset_data', p_mode, 'DELETE', jsonb_build_object('mode', p_mode), p_actor);

  return jsonb_build_object('mode', p_mode, 'removed_user_ids', to_jsonb(v_removed));
end;
$$;

create or replace view public.entry_list with (security_invoker = true) as
SELECT 'inflow'::text AS kind,
    i.id,
    i.entry_date,
    i.sort_at,
    i.account_id,
    a.name AS account_name,
    NULL::uuid AS counter_account_id,
    NULL::text AS counter_account_name,
    i.category_id,
    c.name AS category_name,
    c.code AS category_code,
    i.subcategory_id,
    s.name AS subcategory_name,
    s.code AS subcategory_code,
        CASE
            WHEN c.code = 'SALES_TO'::text THEN s.name
            ELSE NULL::text
        END AS sales_by,
    i.amount,
    i.note,
    false AS is_in_out,
    i.is_in_out_total,
    i.created_at,
    i.created_by,
    cp.name AS created_by_name,
    i.updated_at,
    i.updated_by,
    up.name AS updated_by_name,
    i.version,
    i.voided_at,
    i.void_reason,
    (EXISTS ( SELECT 1
           FROM change_requests r
          WHERE r.entry_kind = 'inflow'::text AND r.entry_id = i.id AND r.status = 'pending'::text)) AS has_pending_request,
    NULL::uuid AS employee_id,
    NULL::text AS employee_name
   FROM inflows i
     JOIN accounts a ON a.id = i.account_id
     LEFT JOIN categories c ON c.id = i.category_id
     LEFT JOIN subcategories s ON s.id = i.subcategory_id
     LEFT JOIN profiles cp ON cp.user_id = i.created_by
     LEFT JOIN profiles up ON up.user_id = i.updated_by
UNION ALL
 SELECT 'outflow'::text AS kind,
    o.id,
    o.entry_date,
    o.sort_at,
    o.account_id,
    a.name AS account_name,
    NULL::uuid AS counter_account_id,
    NULL::text AS counter_account_name,
    o.category_id,
    c.name AS category_name,
    c.code AS category_code,
    o.subcategory_id,
    s.name AS subcategory_name,
    s.code AS subcategory_code,
    NULL::text AS sales_by,
    o.amount,
    o.note,
    o.is_in_out,
    false AS is_in_out_total,
    o.created_at,
    o.created_by,
    cp.name AS created_by_name,
    o.updated_at,
    o.updated_by,
    up.name AS updated_by_name,
    o.version,
    o.voided_at,
    o.void_reason,
    (EXISTS ( SELECT 1
           FROM change_requests r
          WHERE r.entry_kind = 'outflow'::text AND r.entry_id = o.id AND r.status = 'pending'::text)) AS has_pending_request,
    o.employee_id,
    em.name AS employee_name
   FROM outflows o
     JOIN accounts a ON a.id = o.account_id
     LEFT JOIN categories c ON c.id = o.category_id
     LEFT JOIN subcategories s ON s.id = o.subcategory_id
     LEFT JOIN profiles cp ON cp.user_id = o.created_by
     LEFT JOIN profiles up ON up.user_id = o.updated_by
     LEFT JOIN employees em ON em.id = o.employee_id
UNION ALL
 SELECT 'transfer'::text AS kind,
    t.id,
    t.entry_date,
    t.sort_at,
    t.source_account_id AS account_id,
    a.name AS account_name,
    t.destination_account_id AS counter_account_id,
    d.name AS counter_account_name,
    NULL::uuid AS category_id,
    NULL::text AS category_name,
    NULL::text AS category_code,
    NULL::uuid AS subcategory_id,
    NULL::text AS subcategory_name,
    NULL::text AS subcategory_code,
    NULL::text AS sales_by,
    t.amount,
    t.note,
    false AS is_in_out,
    false AS is_in_out_total,
    t.created_at,
    t.created_by,
    cp.name AS created_by_name,
    t.updated_at,
    t.updated_by,
    up.name AS updated_by_name,
    t.version,
    t.voided_at,
    t.void_reason,
    (EXISTS ( SELECT 1
           FROM change_requests r
          WHERE r.entry_kind = 'transfer'::text AND r.entry_id = t.id AND r.status = 'pending'::text)) AS has_pending_request,
    NULL::uuid AS employee_id,
    NULL::text AS employee_name
   FROM transfers t
     JOIN accounts a ON a.id = t.source_account_id
     JOIN accounts d ON d.id = t.destination_account_id
     LEFT JOIN profiles cp ON cp.user_id = t.created_by
     LEFT JOIN profiles up ON up.user_id = t.updated_by;

create or replace view public.change_request_list with (security_invoker = true) as
SELECT r.id,
    r.entry_kind,
    r.entry_id,
    r.request_type,
    r.proposed_changes,
    r.reason,
    r.status,
    r.entry_version,
    r.requested_by,
    rp.name AS requested_by_name,
    r.requested_at,
    r.decided_by,
    dp.name AS decided_by_name,
    r.decided_at,
    r.decision_note,
        CASE
            WHEN r.request_type = 'create'::text THEN (r.proposed_changes ->> 'entry_date'::text)::date
            ELSE e.entry_date
        END AS entry_date,
        CASE
            WHEN r.request_type = 'create'::text THEN pa.id
            ELSE e.account_id
        END AS entry_account_id,
        CASE
            WHEN r.request_type = 'create'::text THEN pa.name
            ELSE e.account_name
        END AS entry_account_name,
        CASE
            WHEN r.request_type = 'create'::text THEN pc.id
            ELSE e.counter_account_id
        END AS entry_counter_account_id,
        CASE
            WHEN r.request_type = 'create'::text THEN pc.name
            ELSE e.counter_account_name
        END AS entry_counter_account_name,
        CASE
            WHEN r.request_type = 'create'::text THEN pcat.id
            ELSE e.category_id
        END AS entry_category_id,
        CASE
            WHEN r.request_type = 'create'::text THEN pcat.name
            ELSE e.category_name
        END AS entry_category_name,
        CASE
            WHEN r.request_type = 'create'::text THEN psub.id
            ELSE e.subcategory_id
        END AS entry_subcategory_id,
        CASE
            WHEN r.request_type = 'create'::text THEN psub.name
            ELSE e.subcategory_name
        END AS entry_subcategory_name,
        CASE
            WHEN r.request_type = 'create'::text THEN (r.proposed_changes ->> 'amount'::text)::bigint
            ELSE e.amount
        END AS entry_amount,
        CASE
            WHEN r.request_type = 'create'::text THEN r.proposed_changes ->> 'note'::text
            ELSE e.note
        END AS entry_note,
        CASE
            WHEN r.request_type = 'create'::text THEN COALESCE((r.proposed_changes ->> 'is_in_out'::text)::boolean, false)
            ELSE e.is_in_out
        END AS entry_is_in_out,
    e.version AS entry_current_version,
    e.voided_at AS entry_voided_at,
        CASE
            WHEN r.request_type = 'create'::text THEN pemp.id
            ELSE e.employee_id
        END AS entry_employee_id,
        CASE
            WHEN r.request_type = 'create'::text THEN pemp.name
            ELSE e.employee_name
        END AS entry_employee_name
   FROM change_requests r
     JOIN profiles rp ON rp.user_id = r.requested_by
     LEFT JOIN profiles dp ON dp.user_id = r.decided_by
     LEFT JOIN entry_list e ON e.kind = r.entry_kind AND e.id = r.entry_id
     LEFT JOIN accounts pa ON r.request_type = 'create'::text AND pa.id = COALESCE(r.proposed_changes ->> 'account_id'::text, r.proposed_changes ->> 'source_account_id'::text)::uuid
     LEFT JOIN accounts pc ON r.request_type = 'create'::text AND pc.id = ((r.proposed_changes ->> 'destination_account_id'::text)::uuid)
     LEFT JOIN categories pcat ON r.request_type = 'create'::text AND pcat.id = ((r.proposed_changes ->> 'category_id'::text)::uuid)
     LEFT JOIN subcategories psub ON r.request_type = 'create'::text AND psub.id = ((r.proposed_changes ->> 'subcategory_id'::text)::uuid)
     LEFT JOIN employees pemp ON r.request_type = 'create'::text AND pemp.id = ((r.proposed_changes ->> 'employee_id'::text)::uuid);

create or replace view reporting.outflows as
SELECT o.id,
    o.entry_date,
    date_trunc('week'::text, o.entry_date::timestamp without time zone)::date AS week_start,
    date_trunc('month'::text, o.entry_date::timestamp without time zone)::date AS month_start,
    o.account_id,
    a.name AS account_name,
    o.category_id,
    c.name AS category_name,
    c.code AS category_code,
    c.report_group,
    o.subcategory_id,
    s.name AS subcategory_name,
    s.code AS subcategory_code,
    o.amount,
    o.note,
    o.is_in_out,
    o.sort_at,
    o.created_at,
    o.created_by,
    p.name AS created_by_name,
    o.employee_id,
    em.name AS employee_name
   FROM outflows o
     JOIN accounts a ON a.id = o.account_id
     JOIN categories c ON c.id = o.category_id
     JOIN subcategories s ON s.id = o.subcategory_id
     LEFT JOIN profiles p ON p.user_id = o.created_by
     LEFT JOIN employees em ON em.id = o.employee_id
  WHERE o.voided_at IS NULL;

create function private.period_by_employee(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'employee_id', x.employee_id, 'employee_name', x.employee_name,
               'subcategory_name', x.subcategory_name, 'count', x.entries, 'total', x.total
             )
             order by x.total desc, x.employee_name, x.subcategory_name
           ),
           '[]'::jsonb
         )
    from (
      select o.employee_id, o.employee_name, o.subcategory_name, count(*)::integer as entries, sum(o.amount)::bigint as total
        from reporting.outflows o
       where o.employee_id is not null and o.entry_date between p_from and p_to
       group by 1, 2, 3
    ) x
$$;

revoke all on function public.list_employees_admin() from public, anon;
revoke all on function public.save_employee(uuid, integer, text, text, uuid, boolean) from public, anon;
revoke all on function public.delete_employee(uuid) from public, anon;
revoke all on function public.save_subcategory(uuid, integer, uuid, text, boolean, integer, boolean) from public, anon;
revoke all on function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean, uuid) from public, anon;
revoke all on function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean, uuid) from public, anon;
grant execute on function public.list_employees_admin() to authenticated;
grant execute on function public.save_employee(uuid, integer, text, text, uuid, boolean) to authenticated;
grant execute on function public.delete_employee(uuid) to authenticated;
grant execute on function public.save_subcategory(uuid, integer, uuid, text, boolean, integer, boolean) to authenticated;
grant execute on function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean, uuid) to authenticated;
grant execute on function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean, uuid) to authenticated;
