-- Sales TO names can be linked to an employee; the employee's incentive rate keeps a history.
alter table public.employees add column sales_subcategory_id uuid references public.subcategories (id);
create unique index employees_sales_key on public.employees (sales_subcategory_id) where sales_subcategory_id is not null;

create function private.guard_employee_sales()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sales_subcategory_id is not null
     and (tg_op = 'INSERT' or new.sales_subcategory_id is distinct from old.sales_subcategory_id)
     and not exists (
       select 1
         from public.subcategories s
         join public.categories c on c.id = s.category_id
        where s.id = new.sales_subcategory_id and c.code = 'SALES_TO'
     ) then
    raise exception 'invalid_category';
  end if;
  return new;
end;
$$;

create trigger employees_guard_sales
  before insert or update on public.employees
  for each row execute function private.guard_employee_sales();

-- A null effective_from is the first rate ever set; it applies to every entry before the next change.
create table public.employee_incentive_rates (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  rate numeric(5,2) not null,
  effective_from date,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint employee_incentive_rates_rate_range check (rate between 0 and 100),
  constraint employee_incentive_rates_key unique nulls not distinct (employee_id, effective_from)
);

create index employee_incentive_rates_created_by_idx on public.employee_incentive_rates (created_by);

create trigger employee_incentive_rates_set_audit_fields
  before insert or update on public.employee_incentive_rates
  for each row execute function private.set_audit_fields();
create trigger employee_incentive_rates_audit_log
  after insert or update or delete on public.employee_incentive_rates
  for each row execute function private.audit_row('id');

alter table public.employee_incentive_rates enable row level security;

create policy employee_incentive_rates_select on public.employee_incentive_rates
  for select to authenticated
  using ((select private.is_manager()));
grant select on public.employee_incentive_rates to authenticated;

create function private.incentive_rate_at(p_employee_id uuid, p_date date)
returns numeric
language sql
stable
set search_path = ''
as $$
  select r.rate
    from public.employee_incentive_rates r
   where r.employee_id = p_employee_id and (r.effective_from is null or r.effective_from <= p_date)
   order by r.effective_from desc nulls last
   limit 1
$$;

create or replace function private.employee_json(p_id uuid)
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
    'in_use', exists (select 1 from public.outflows o where o.employee_id = e.id),
    'sales_subcategory_id', e.sales_subcategory_id,
    'sales_name', s.name,
    'incentive_rate', cur.rate,
    'rate_since', cur.effective_from,
    'previous_rate', prev.rate
  )
  from public.employees e
  left join public.profiles p on p.user_id = e.profile_id
  left join public.subcategories s on s.id = e.sales_subcategory_id
  left join lateral (
    select r.rate, r.effective_from
      from public.employee_incentive_rates r
     where r.employee_id = e.id and (r.effective_from is null or r.effective_from <= private.today_local())
     order by r.effective_from desc nulls last
     limit 1
  ) cur on true
  left join lateral (
    select r.rate
      from public.employee_incentive_rates r
     where r.employee_id = e.id
       and cur.effective_from is not null
       and (r.effective_from is null or r.effective_from < cur.effective_from)
     order by r.effective_from desc nulls last
     limit 1
  ) prev on true
  where e.id = p_id
$$;

drop function public.save_employee(uuid, integer, text, text, uuid, boolean);

-- Omitted sales link and rate keep what is stored; p_clear_sales_link unlinks the name.
create function public.save_employee(
  p_id uuid,
  p_expected_version integer,
  p_name text,
  p_note text default null,
  p_profile_id uuid default null,
  p_is_active boolean default true,
  p_sales_subcategory_id uuid default null,
  p_clear_sales_link boolean default false,
  p_incentive_rate numeric default null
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
  v_sales uuid;
  v_rate numeric(5,2);
  v_today date := private.today_local();
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 100, true);
  v_note := private.clean_text(p_note, 500);

  if coalesce(p_clear_sales_link, false) and p_sales_subcategory_id is not null then
    raise exception 'invalid_request';
  end if;
  if p_incentive_rate is not null then
    if p_incentive_rate < 0 or p_incentive_rate > 100 or p_incentive_rate <> round(p_incentive_rate, 2) then
      raise exception 'invalid_rate';
    end if;
    v_rate := round(p_incentive_rate, 2);
  end if;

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

  v_sales := case
    when coalesce(p_clear_sales_link, false) then null
    when p_sales_subcategory_id is not null then p_sales_subcategory_id
    else v_current.sales_subcategory_id
  end;
  if v_sales is not null and v_sales is distinct from v_current.sales_subcategory_id then
    if not exists (
      select 1
        from public.subcategories s
        join public.categories c on c.id = s.category_id
       where s.id = v_sales and c.code = 'SALES_TO'
    ) then
      raise exception 'invalid_category';
    end if;
    if not exists (select 1 from public.subcategories s where s.id = v_sales and s.is_active) then
      raise exception 'inactive_reference';
    end if;
  end if;

  if p_id is null then
    insert into public.employees (name, note, profile_id, is_active, sales_subcategory_id)
    values (v_name, v_note, p_profile_id, coalesce(p_is_active, true), v_sales)
    returning id into v_id;
  else
    update public.employees
       set name = v_name,
           note = v_note,
           profile_id = p_profile_id,
           is_active = coalesce(p_is_active, v_current.is_active),
           sales_subcategory_id = v_sales
     where id = p_id;
    v_id := p_id;
  end if;

  if v_rate is not null then
    if not exists (select 1 from public.employee_incentive_rates r where r.employee_id = v_id) then
      insert into public.employee_incentive_rates (employee_id, rate, effective_from) values (v_id, v_rate, null);
    elsif v_rate is distinct from private.incentive_rate_at(v_id, v_today) then
      insert into public.employee_incentive_rates (employee_id, rate, effective_from)
      values (v_id, v_rate, v_today)
      on conflict on constraint employee_incentive_rates_key do update set rate = excluded.rate;

      -- Changing back on the same day leaves no row behind.
      delete from public.employee_incentive_rates r
       where r.employee_id = v_id and r.effective_from = v_today
         and r.rate is not distinct from private.incentive_rate_at(v_id, v_today - 1);
    end if;
  end if;

  return private.employee_json(v_id);
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  raise exception '%', case v_constraint
    when 'employees_profile_key' then 'already_linked'
    when 'employees_sales_key' then 'sales_already_linked'
    else 'duplicate_name'
  end;
end;
$$;

-- Purchase lines: one outflow, many items. The parent row keeps the total and mirrors line 1's rincian and item,
-- so readers that know nothing about lines still show something sensible; rincian and item totals read private.outflow_parts.
create table public.outflow_lines (
  id uuid primary key default gen_random_uuid(),
  outflow_id uuid not null references public.outflows (id) on delete cascade,
  line_no smallint not null,
  subcategory_id uuid not null,
  item_id uuid not null,
  amount bigint not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint outflow_lines_line_no_range check (line_no between 1 and 20),
  constraint outflow_lines_amount_range check (amount between 1 and 999999999999),
  constraint outflow_lines_item_fkey foreign key (item_id, subcategory_id) references public.items (id, subcategory_id),
  constraint outflow_lines_outflow_line_key unique (outflow_id, line_no)
);

create index outflow_lines_subcategory_idx on public.outflow_lines (subcategory_id);
create index outflow_lines_item_idx on public.outflow_lines (item_id);
create index outflow_lines_created_by_idx on public.outflow_lines (created_by);

create trigger outflow_lines_set_audit_fields
  before insert or update on public.outflow_lines
  for each row execute function private.set_audit_fields();
create trigger outflow_lines_audit_log
  after insert or update or delete on public.outflow_lines
  for each row execute function private.audit_row('outflow_id', 'line_no');

alter table public.outflow_lines enable row level security;

create policy outflow_lines_select on public.outflow_lines
  for select to authenticated
  using (exists (select 1 from public.outflows o where o.id = outflow_id));
grant select on public.outflow_lines to authenticated;

-- Last line of defence behind the RPCs; deferred because a list is written in several statements.
create function private.check_outflow_lines()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := case tg_op when 'DELETE' then old.outflow_id else new.outflow_id end;
  v_parent public.outflows;
  v_count integer;
  v_max smallint;
  v_sum bigint;
  v_first record;
begin
  select * into v_parent from public.outflows o where o.id = v_id;
  if not found then
    return null;
  end if;

  select count(*), max(l.line_no), coalesce(sum(l.amount), 0) into v_count, v_max, v_sum
    from public.outflow_lines l where l.outflow_id = v_id;
  if v_count = 0 then
    return null;
  end if;

  select l.subcategory_id, l.item_id into v_first
    from public.outflow_lines l where l.outflow_id = v_id and l.line_no = 1;
  if v_count not between 2 and 20
     or v_max <> v_count
     or v_sum <> v_parent.amount
     or v_parent.employee_id is not null
     or not exists (select 1 from public.categories c where c.id = v_parent.category_id and c.code = 'PURCHASE')
     or v_first.subcategory_id is distinct from v_parent.subcategory_id
     or v_first.item_id is distinct from v_parent.item_id then
    raise exception 'invalid_lines';
  end if;
  return null;
end;
$$;

create constraint trigger outflow_lines_consistency
  after insert or update or delete on public.outflow_lines
  deferrable initially deferred
  for each row execute function private.check_outflow_lines();

-- One row per line of a multi-line outflow and one row per single outflow: the source for every rincian and item total.
create view private.outflow_parts as
select
  o.id as outflow_id,
  coalesce(l.line_no, 1)::smallint as line_no,
  o.entry_date,
  o.account_id,
  o.category_id,
  coalesce(l.subcategory_id, o.subcategory_id) as subcategory_id,
  coalesce(l.item_id, o.item_id) as item_id,
  coalesce(l.amount, o.amount) as amount,
  o.is_in_out,
  o.voided_at,
  o.created_by,
  o.employee_id,
  l.id is not null as is_line
from public.outflows o
left join public.outflow_lines l on l.outflow_id = o.id;

create function private.normalize_lines(p_lines jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_result jsonb := '[]'::jsonb;
  v_element jsonb;
  v_subcategory uuid;
  v_item uuid;
  v_amount bigint;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 2 and 20 then
    raise exception 'invalid_lines';
  end if;

  for v_element in select e.value from jsonb_array_elements(p_lines) with ordinality as e (value, n) order by e.n loop
    if jsonb_typeof(v_element) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_element) as k where k not in ('subcategory_id', 'item_id', 'amount'))
       or jsonb_typeof(v_element -> 'subcategory_id') is distinct from 'string'
       or jsonb_typeof(v_element -> 'amount') is distinct from 'number'
       or coalesce(jsonb_typeof(v_element -> 'item_id') not in ('string', 'null'), false) then
      raise exception 'invalid_lines';
    end if;

    begin
      v_subcategory := (v_element ->> 'subcategory_id')::uuid;
      v_item := (v_element ->> 'item_id')::uuid;
      v_amount := (v_element ->> 'amount')::bigint;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_lines';
    end;
    if v_amount < 1 then
      raise exception 'invalid_lines';
    end if;
    perform private.assert_amount(v_amount);

    if v_item is null then
      select i.id into v_item from public.items i where i.subcategory_id = v_subcategory and i.code = 'OTHERS';
    end if;
    v_result := v_result || jsonb_build_array(
      jsonb_build_object('subcategory_id', v_subcategory, 'item_id', v_item, 'amount', v_amount)
    );
  end loop;
  return v_result;
end;
$$;

-- A rincian or item the entry already carries may have been archived since; a new one may not.
create function private.assert_lines(
  p_lines jsonb,
  p_category_id uuid,
  p_amount bigint,
  p_employee_id uuid,
  p_current_lines jsonb default null
)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_line jsonb;
  v_subcategory record;
  v_item record;
begin
  if p_employee_id is not null
     or not exists (select 1 from public.categories c where c.id = p_category_id and c.code = 'PURCHASE')
     or (select sum((l ->> 'amount')::bigint) from jsonb_array_elements(p_lines) as l) is distinct from p_amount then
    raise exception 'invalid_lines';
  end if;

  for v_line in select l.value from jsonb_array_elements(p_lines) as l loop
    select s.is_active, s.per_employee into v_subcategory
      from public.subcategories s
     where s.id = (v_line ->> 'subcategory_id')::uuid and s.category_id = p_category_id;
    if not found or v_subcategory.per_employee then
      raise exception 'invalid_lines';
    end if;

    select i.is_active into v_item
      from public.items i
     where i.id = (v_line ->> 'item_id')::uuid and i.subcategory_id = (v_line ->> 'subcategory_id')::uuid;
    if not found then
      raise exception 'invalid_lines';
    end if;

    if (not v_subcategory.is_active
        and not exists (select 1 from jsonb_array_elements(p_current_lines) as c where c ->> 'subcategory_id' = v_line ->> 'subcategory_id'))
       or (not v_item.is_active
        and not exists (select 1 from jsonb_array_elements(p_current_lines) as c where c ->> 'item_id' = v_line ->> 'item_id')) then
      raise exception 'inactive_reference';
    end if;
  end loop;
end;
$$;

create function private.stored_lines(p_outflow_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_agg(
           jsonb_build_object('subcategory_id', l.subcategory_id, 'item_id', l.item_id, 'amount', l.amount)
           order by l.line_no
         )
    from public.outflow_lines l
   where l.outflow_id = p_outflow_id
$$;

create function private.same_lines(p_outflow_id uuid, p_lines jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.stored_lines(p_outflow_id) is not distinct from
         case when p_lines is null or p_lines in ('null'::jsonb, '[]'::jsonb) then null else private.normalize_lines(p_lines) end
$$;

create function private.write_outflow_lines(p_outflow_id uuid, p_lines jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_lines is null then
    delete from public.outflow_lines where outflow_id = p_outflow_id;
    return;
  end if;

  delete from public.outflow_lines where outflow_id = p_outflow_id and line_no > jsonb_array_length(p_lines);
  insert into public.outflow_lines as l (outflow_id, line_no, subcategory_id, item_id, amount)
  select p_outflow_id, e.n::smallint, (e.value ->> 'subcategory_id')::uuid, (e.value ->> 'item_id')::uuid, (e.value ->> 'amount')::bigint
    from jsonb_array_elements(p_lines) with ordinality as e (value, n)
  on conflict (outflow_id, line_no) do update
    set subcategory_id = excluded.subcategory_id, item_id = excluded.item_id, amount = excluded.amount
    where (l.subcategory_id, l.item_id, l.amount) is distinct from (excluded.subcategory_id, excluded.item_id, excluded.amount);
end;
$$;

create function private.outflow_lines_between(p_from date, p_to date, p_account_id uuid default null)
returns table (outflow_id uuid, line_count integer, lines jsonb)
language sql
stable
set search_path = ''
as $$
  select l.outflow_id,
         count(*)::integer,
         jsonb_agg(
           jsonb_build_object(
             'line_no', l.line_no,
             'subcategory_id', l.subcategory_id,
             'subcategory_name', s.name,
             'item_id', l.item_id,
             'item_name', i.name,
             'item_is_system', i.is_system,
             'amount', l.amount
           )
           order by l.line_no
         )
    from public.outflow_lines l
    join public.outflows o on o.id = l.outflow_id
    left join public.subcategories s on s.id = l.subcategory_id
    left join public.items i on i.id = l.item_id
   where o.entry_date between p_from and p_to and (p_account_id is null or o.account_id = p_account_id)
   group by l.outflow_id
$$;

-- Lines as the audit trail knew them before the given audit row. The RPCs write the parent first and its lines after,
-- so the lines of one change sit between the parent's audit row and the next one.
create function private.outflow_lines_before(p_outflow_id uuid, p_audit_id bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'line_no', (x.data ->> 'line_no')::integer,
               'subcategory_id', x.data -> 'subcategory_id',
               'item_id', x.data -> 'item_id',
               'amount', x.data -> 'amount'
             )
             order by (x.data ->> 'line_no')::integer
           ),
           '[]'::jsonb
         )
    from (
      select distinct on (a.row_id) a.action, coalesce(a.new_data, a.old_data) as data
        from private.audit_log a
       where a.table_name = 'outflow_lines'
         and a.row_id like p_outflow_id::text || ':%'
         and a.id < p_audit_id
       order by a.row_id, a.id desc
    ) x
   where x.action <> 'DELETE'
$$;

drop function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid);

create function public.create_outflow(p_id uuid, p_entry_date date, p_account_id uuid, p_category_id uuid, p_subcategory_id uuid, p_amount bigint, p_note text default null, p_is_in_out boolean default false, p_employee_id uuid default null, p_item_id uuid default null, p_lines jsonb default null)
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
  v_item uuid;
  v_subcategory uuid := p_subcategory_id;
  v_lines jsonb;
begin
  if p_id is null then
    raise exception 'invalid_text';
  end if;

  select * into v_row from public.outflows o where o.id = p_id;
  if found then
    if v_row.created_by is not distinct from v_uid and private.same_lines(p_id, p_lines) then
      return to_jsonb(v_row);
    end if;
    raise exception 'duplicate_id';
  end if;

  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  if p_lines is not null and p_lines not in ('null'::jsonb, '[]'::jsonb) then
    v_lines := private.normalize_lines(p_lines);
    perform private.assert_lines(v_lines, p_category_id, p_amount, p_employee_id);
    v_subcategory := (v_lines -> 0 ->> 'subcategory_id')::uuid;
    v_item := (v_lines -> 0 ->> 'item_id')::uuid;
  else
    perform private.assert_category('outflow', p_category_id, p_subcategory_id);
    v_employee := private.assert_employee(p_subcategory_id, p_employee_id);
    v_item := private.assert_item(p_subcategory_id, p_item_id);
  end if;
  perform private.assert_amount(p_amount);

  begin
    insert into public.outflows (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out, employee_id, item_id)
    values (p_id, p_entry_date, p_account_id, p_category_id, v_subcategory, p_amount, v_note,
            coalesce(p_is_in_out, false), v_employee, v_item)
    returning * into v_row;
    if v_lines is not null then
      perform private.write_outflow_lines(p_id, v_lines);
    end if;
  exception when unique_violation then
    select * into v_row from public.outflows o where o.id = p_id;
    if not found or v_row.created_by is distinct from v_uid or not private.same_lines(p_id, p_lines) then
      raise exception 'duplicate_id';
    end if;
  end;

  return to_jsonb(v_row);
end;
$$;

drop function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid);

create function public.update_outflow(p_id uuid, p_expected_version integer, p_entry_date date, p_account_id uuid, p_category_id uuid, p_subcategory_id uuid, p_amount bigint, p_note text default null, p_is_in_out boolean default false, p_employee_id uuid default null, p_item_id uuid default null, p_lines jsonb default null)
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
  v_item uuid;
  v_subcategory uuid := p_subcategory_id;
  v_old_subcategory uuid;
  v_old_item uuid;
  v_lines jsonb;
  v_old_lines jsonb;
begin
  perform private.prepare_modify('outflow', p_id, p_expected_version, v_uid, v_manager, 'edit');
  perform private.assert_entry_date(p_entry_date, v_manager);
  perform private.assert_account(p_account_id);
  select o.employee_id, o.subcategory_id, o.item_id into v_employee, v_old_subcategory, v_old_item
    from public.outflows o where o.id = p_id;
  v_old_lines := private.stored_lines(p_id);

  -- Lines left out keep an existing list, but only while the rest of the call still matches it; an empty list makes a single entry.
  if p_lines is null or p_lines = 'null'::jsonb then
    if v_old_lines is not null then
      if p_amount is distinct from (select o.amount from public.outflows o where o.id = p_id)
         or p_subcategory_id is distinct from v_old_subcategory
         or (p_item_id is not null and p_item_id is distinct from v_old_item) then
        raise exception 'invalid_lines';
      end if;
      v_lines := v_old_lines;
    end if;
  elsif p_lines <> '[]'::jsonb then
    v_lines := private.normalize_lines(p_lines);
  end if;

  if v_lines is not null then
    perform private.assert_lines(v_lines, p_category_id, p_amount, case when p_lines is null or p_lines = 'null'::jsonb then null else p_employee_id end, v_old_lines);
    v_subcategory := (v_lines -> 0 ->> 'subcategory_id')::uuid;
    v_item := (v_lines -> 0 ->> 'item_id')::uuid;
    v_employee := null;
  else
    perform private.assert_category('outflow', p_category_id, p_subcategory_id);
    v_employee := private.assert_employee(p_subcategory_id, p_employee_id, v_employee);
    -- No item sent: the entry keeps its own while the rincian stays, otherwise the trigger picks Lainnya.
    v_item := private.assert_item(
      p_subcategory_id,
      case when p_item_id is null and p_subcategory_id = v_old_subcategory then v_old_item else p_item_id end,
      v_old_item
    );
  end if;
  perform private.assert_amount(p_amount);

  update public.outflows
     set entry_date = p_entry_date,
         account_id = p_account_id,
         category_id = p_category_id,
         subcategory_id = v_subcategory,
         amount = p_amount,
         note = v_note,
         is_in_out = coalesce(p_is_in_out, false),
         employee_id = v_employee,
         item_id = v_item
   where id = p_id
   returning * into v_row;
  perform private.write_outflow_lines(p_id, v_lines);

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
  v_item uuid;
  v_lines jsonb;
begin
  if p_kind is null or p_kind not in ('inflow', 'outflow', 'transfer')
     or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'invalid_text';
  end if;

  v_required := case p_kind
    when 'transfer' then array['id', 'entry_date', 'source_account_id', 'destination_account_id', 'amount']
    else array['id', 'entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount']
  end;
  v_allowed := v_required || case p_kind when 'outflow' then array['note', 'is_in_out', 'employee_id', 'item_id', 'lines'] else array['note'] end;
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
    if p_kind = 'outflow' and jsonb_typeof(p_payload -> 'lines') is not null and p_payload -> 'lines' not in ('null'::jsonb, '[]'::jsonb) then
      v_lines := private.normalize_lines(p_payload -> 'lines');
      perform private.assert_lines(v_lines, v_category, v_amount, private.json_uuid(p_payload, 'employee_id'));
      v_subcategory := (v_lines -> 0 ->> 'subcategory_id')::uuid;
      v_item := (v_lines -> 0 ->> 'item_id')::uuid;
    else
      perform private.assert_category(p_kind, v_category, v_subcategory);
      if p_kind = 'outflow' then
        v_employee := private.assert_employee(v_subcategory, private.json_uuid(p_payload, 'employee_id'));
        -- Resolved here so the stored request already names the item the entry will get.
        v_item := coalesce(
          private.assert_item(v_subcategory, private.json_uuid(p_payload, 'item_id')),
          (select i.id from public.items i where i.subcategory_id = v_subcategory and i.code = 'OTHERS')
        );
      end if;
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
                              'employee_id', v_employee, 'item_id', v_item)
           || case when v_lines is null then '{}'::jsonb else jsonb_build_object('lines', v_lines) end;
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
    insert into public.outflows as t (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out, employee_id, item_id)
    values ((p_payload ->> 'id')::uuid, (p_payload ->> 'entry_date')::date, (p_payload ->> 'account_id')::uuid,
            (p_payload ->> 'category_id')::uuid, (p_payload ->> 'subcategory_id')::uuid,
            (p_payload ->> 'amount')::bigint, p_payload ->> 'note', (p_payload ->> 'is_in_out')::boolean,
            (p_payload ->> 'employee_id')::uuid, (p_payload ->> 'item_id')::uuid)
    returning to_jsonb(t) into v_row;
    if jsonb_typeof(p_payload -> 'lines') = 'array' then
      perform private.write_outflow_lines((p_payload ->> 'id')::uuid, p_payload -> 'lines');
    end if;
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
  v_item uuid;
  v_lines jsonb;
  v_lines_keep jsonb;
  v_lines_changed boolean := false;
begin
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb then
    raise exception 'invalid_text';
  end if;

  v_allowed := case p_kind
    when 'inflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note']
    when 'outflow' then array['entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount', 'note', 'is_in_out', 'employee_id', 'item_id', 'lines']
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
    v_item := v_out.item_id;
    v_lines_keep := private.stored_lines(p_entry_id);
    v_lines := v_lines_keep;
  end if;

  if p_changes ? 'entry_date' then v_date := private.json_date(p_changes, 'entry_date'); end if;
  if p_changes ? 'account_id' then v_account := private.json_uuid(p_changes, 'account_id'); end if;
  if p_changes ? 'category_id' then v_category := private.json_uuid(p_changes, 'category_id'); end if;
  if p_changes ? 'subcategory_id' then v_subcategory := private.json_uuid(p_changes, 'subcategory_id'); end if;
  if p_changes ? 'amount' then v_amount := private.json_amount(p_changes, 'amount'); end if;
  if p_changes ? 'note' then v_note := private.clean_text(p_changes ->> 'note', 500); end if;
  if p_kind = 'outflow' and p_changes ? 'employee_id' then v_employee := private.json_uuid(p_changes, 'employee_id'); end if;
  if p_kind = 'outflow' and p_changes ? 'item_id' then
    v_item := private.json_uuid(p_changes, 'item_id');
  elsif p_kind = 'outflow' and v_subcategory is distinct from v_out.subcategory_id then
    v_item := null;
  end if;
  if p_kind = 'outflow' and p_changes ? 'is_in_out' then v_in_out := coalesce(private.json_bool(p_changes, 'is_in_out'), false); end if;
  if p_kind = 'outflow' and p_changes ? 'lines' then
    v_lines_changed := true;
    v_lines := case when p_changes -> 'lines' in ('null'::jsonb, '[]'::jsonb) then null else private.normalize_lines(p_changes -> 'lines') end;
  end if;

  perform private.assert_request_date(v_date, p_is_manager);
  perform private.assert_account(v_account);
  if v_lines is not null then
    if v_lines_changed then
      perform private.assert_lines(v_lines, v_category, v_amount, case when p_changes ? 'employee_id' then v_employee end, v_lines_keep);
      v_subcategory := (v_lines -> 0 ->> 'subcategory_id')::uuid;
      v_item := (v_lines -> 0 ->> 'item_id')::uuid;
      v_employee := null;
    else
      perform private.assert_lines(v_lines, v_category, v_amount, v_employee, v_lines_keep);
      if (v_subcategory, v_item) is distinct from ((v_lines -> 0 ->> 'subcategory_id')::uuid, (v_lines -> 0 ->> 'item_id')::uuid) then
        raise exception 'invalid_lines';
      end if;
    end if;
  else
    perform private.assert_category(p_kind, v_category, v_subcategory);
    if p_kind = 'outflow' then
      v_employee := private.assert_employee(v_subcategory, v_employee, v_out.employee_id);
      v_item := private.assert_item(v_subcategory, v_item, v_out.item_id);
    end if;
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
    if not p_apply and (v_date, v_account, v_category, v_subcategory, v_amount, v_note, v_in_out, v_employee, v_item)
         is not distinct from (v_out.entry_date, v_out.account_id, v_out.category_id, v_out.subcategory_id, v_out.amount, v_out.note, v_out.is_in_out, v_out.employee_id, v_out.item_id)
       and v_lines is not distinct from v_lines_keep then
      raise exception 'invalid_text';
    end if;
    if p_apply then
      update public.outflows
         set entry_date = v_date, account_id = v_account, category_id = v_category,
             subcategory_id = v_subcategory, amount = v_amount, note = v_note, is_in_out = v_in_out,
             employee_id = v_employee, item_id = v_item
       where id = p_entry_id
       returning * into v_out;
      if v_lines_changed then
        perform private.write_outflow_lines(p_entry_id, v_lines);
      end if;
      return to_jsonb(v_out);
    end if;
  end if;
  return null;
end;
$$;

create or replace function public.submit_change_request(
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
  if p_id is null
     or p_entry_kind is null or p_entry_kind not in ('inflow', 'outflow', 'transfer')
     or p_request_type is null or p_request_type not in ('create', 'edit', 'void')
     or (p_request_type = 'create') <> (p_entry_id is null) then
    raise exception 'invalid_text';
  end if;

  select * into v_existing from public.change_requests r where r.id = p_id;
  if found then
    if v_existing.requested_by = v_uid then
      return to_jsonb(v_existing);
    end if;
    raise exception 'duplicate_id';
  end if;

  if p_request_type = 'create' then
    v_changes := private.check_proposed_entry(p_entry_kind, p_proposed_changes, false);
    insert into public.change_requests (id, entry_kind, request_type, proposed_changes, reason, requested_by)
    values (p_id, p_entry_kind, 'create', v_changes, v_reason, v_uid)
    returning * into v_row;
    return to_jsonb(v_row);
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
    if p_entry_kind = 'outflow' and v_changes -> 'lines' = '[]'::jsonb then
      v_changes := jsonb_set(v_changes, '{lines}', 'null'::jsonb);
    elsif p_entry_kind = 'outflow' and jsonb_typeof(v_changes -> 'lines') = 'array' then
      v_changes := jsonb_set(v_changes, '{lines}', private.normalize_lines(v_changes -> 'lines'));
    end if;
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

create or replace function public.get_entry_history(p_kind text, p_id uuid)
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
                 'old_data', case
                   when p_kind = 'outflow' and l.old_data is not null
                     then l.old_data || jsonb_build_object('lines', private.outflow_lines_before(p_id, l.id))
                   else l.old_data
                 end,
                 'new_data', case
                   when p_kind = 'outflow' and l.new_data is not null
                     then l.new_data || jsonb_build_object('lines', private.outflow_lines_before(p_id, coalesce(l.next_id, 9223372036854775807)))
                   else l.new_data
                 end
               )
               order by l.changed_at desc, l.id desc
             ),
             '[]'::jsonb
           )
      from (
        select a.*, lead(a.id) over (order by a.id) as next_id
          from private.audit_log a
         where a.table_name = v_table and a.row_id = p_id::text
      ) l
      left join public.profiles p on p.user_id = l.changed_by
  );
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
           i.created_by, i.version, i.voided_at, i.void_reason, null::uuid as employee_id, null::uuid as item_id
      from public.inflows i
     where i.account_id = p_account_id and i.entry_date between p_from and p_to
       and (v_include_voided or i.voided_at is null)
    union all
    select 'outflow', 'outflow', o.id, o.entry_date, o.sort_at, o.created_at,
           o.category_id, o.subcategory_id, null::uuid, o.note,
           o.is_in_out, false, o.amount, -o.amount,
           o.created_by, o.version, o.voided_at, o.void_reason, o.employee_id, o.item_id
      from public.outflows o
     where o.account_id = p_account_id and o.entry_date between p_from and p_to
       and (v_include_voided or o.voided_at is null)
    union all
    select 'transfer', 'transfer_out', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.destination_account_id, t.note,
           false, false, t.amount, -t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason, null::uuid, null::uuid
      from public.transfers t
     where t.source_account_id = p_account_id and t.entry_date between p_from and p_to
       and (v_include_voided or t.voided_at is null)
    union all
    select 'transfer', 'transfer_in', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.source_account_id, t.note,
           false, false, t.amount, t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason, null::uuid, null::uuid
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
               'item_id', r.item_id,
               'item_name', it.name,
               'item_code', it.code,
               'line_count', coalesce(ln.line_count, 0),
               'lines', coalesce(ln.lines, '[]'::jsonb),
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
    left join public.employees emp on emp.id = r.employee_id
    left join public.items it on it.id = r.item_id
    left join private.outflow_lines_between(p_from, p_to, p_account_id) ln on ln.outflow_id = r.id;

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
    'items', (select coalesce(jsonb_agg(to_jsonb(t) order by t.subcategory_id, t.sort_order, t.name), '[]'::jsonb) from public.items t),
    'employees', (select coalesce(jsonb_agg(to_jsonb(t) order by lower(t.name), t.id), '[]'::jsonb) from public.employees t),
    'employee_incentive_rates', (select coalesce(jsonb_agg(to_jsonb(t) order by t.employee_id, t.effective_from nulls first), '[]'::jsonb) from public.employee_incentive_rates t),
    'inflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.inflows t),
    'outflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.outflows t),
    'outflow_lines', (
      select coalesce(jsonb_agg(to_jsonb(t) order by o.entry_date, o.sort_at, t.line_no), '[]'::jsonb)
        from public.outflow_lines t
        join public.outflows o on o.id = t.outflow_id
    ),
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
      public.change_requests, public.inflows, public.outflow_lines, public.outflows, public.transfers,
      public.account_access, public.accounts, public.employees, public.employee_incentive_rates;
  else
    truncate table
      public.invoice_items, public.invoices, public.invoice_counters, public.customers,
      public.change_requests, public.inflows, public.outflow_lines, public.outflows, public.transfers,
      public.account_access, public.accounts;
    -- Employees stay, but the Sales TO names they point at are deleted below.
    update public.employees set sales_subcategory_id = null where sales_subcategory_id is not null;
  end if;

  -- Items of a system rincian are not reached by the cascade below.
  delete from public.items where not is_system;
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
    update public.items
       set name = 'Lainnya', sort_order = 1000
     where code = 'OTHERS' and (name, sort_order) is distinct from ('Lainnya', 1000);

    -- The explicit WHERE clauses keep these working under the API's safe-update setting.
    delete from public.manager_signatures where true;
    delete from public.company_profile where true;

    -- The audit-field triggers keep created_by, so the references to the accounts about to go are cleared with them off.
    alter table public.profiles disable trigger profiles_set_audit_fields;
    alter table public.categories disable trigger categories_set_audit_fields;
    alter table public.subcategories disable trigger subcategories_set_audit_fields;
    alter table public.items disable trigger items_set_audit_fields;
    update public.profiles set created_by = null, updated_by = null where user_id = p_actor;
    update public.categories set created_by = null, updated_by = null where true;
    update public.subcategories set created_by = null, updated_by = null where true;
    update public.items set created_by = null, updated_by = null where true;
    alter table public.profiles enable trigger profiles_set_audit_fields;
    alter table public.categories enable trigger categories_set_audit_fields;
    alter table public.subcategories enable trigger subcategories_set_audit_fields;
    alter table public.items enable trigger items_set_audit_fields;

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
    NULL::text AS employee_name,
    NULL::uuid AS item_id,
    NULL::text AS item_name,
    NULL::text AS item_code,
    0 AS line_count,
    '[]'::jsonb AS lines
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
    em.name AS employee_name,
    o.item_id,
    it.name AS item_name,
    it.code AS item_code,
    (SELECT count(*)::integer FROM public.outflow_lines ol WHERE ol.outflow_id = o.id) AS line_count,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('line_no', ol.line_no, 'subcategory_id', ol.subcategory_id, 'subcategory_name', ls.name, 'item_id', ol.item_id, 'item_name', li.name, 'item_is_system', li.code IS NOT NULL, 'amount', ol.amount) ORDER BY ol.line_no)
           FROM public.outflow_lines ol
             LEFT JOIN public.subcategories ls ON ls.id = ol.subcategory_id
             LEFT JOIN public.items li ON li.id = ol.item_id
          WHERE ol.outflow_id = o.id), '[]'::jsonb) AS lines
   FROM outflows o
     JOIN accounts a ON a.id = o.account_id
     LEFT JOIN categories c ON c.id = o.category_id
     LEFT JOIN subcategories s ON s.id = o.subcategory_id
     LEFT JOIN profiles cp ON cp.user_id = o.created_by
     LEFT JOIN profiles up ON up.user_id = o.updated_by
     LEFT JOIN employees em ON em.id = o.employee_id
     LEFT JOIN items it ON it.id = o.item_id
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
    NULL::text AS employee_name,
    NULL::uuid AS item_id,
    NULL::text AS item_name,
    NULL::text AS item_code,
    0 AS line_count,
    '[]'::jsonb AS lines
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
        END AS entry_employee_name,
        CASE
            WHEN r.request_type = 'create'::text THEN pit.id
            ELSE e.item_id
        END AS entry_item_id,
        CASE
            WHEN r.request_type = 'create'::text THEN pit.name
            ELSE e.item_name
        END AS entry_item_name,
        CASE
            WHEN r.request_type = 'create'::text THEN pit.code
            ELSE e.item_code
        END AS entry_item_code,
        CASE
            WHEN r.request_type = 'create'::text THEN COALESCE(jsonb_array_length(pl.lines), 0)
            ELSE COALESCE(e.line_count, 0)
        END AS entry_line_count,
        CASE
            WHEN r.request_type = 'create'::text THEN COALESCE(pl.lines, '[]'::jsonb)
            ELSE COALESCE(e.lines, '[]'::jsonb)
        END AS entry_lines,
    pl.lines AS proposed_lines
   FROM change_requests r
     JOIN profiles rp ON rp.user_id = r.requested_by
     LEFT JOIN profiles dp ON dp.user_id = r.decided_by
     LEFT JOIN entry_list e ON e.kind = r.entry_kind AND e.id = r.entry_id
     LEFT JOIN accounts pa ON r.request_type = 'create'::text AND pa.id = COALESCE(r.proposed_changes ->> 'account_id'::text, r.proposed_changes ->> 'source_account_id'::text)::uuid
     LEFT JOIN accounts pc ON r.request_type = 'create'::text AND pc.id = ((r.proposed_changes ->> 'destination_account_id'::text)::uuid)
     LEFT JOIN categories pcat ON r.request_type = 'create'::text AND pcat.id = ((r.proposed_changes ->> 'category_id'::text)::uuid)
     LEFT JOIN subcategories psub ON r.request_type = 'create'::text AND psub.id = ((r.proposed_changes ->> 'subcategory_id'::text)::uuid)
     LEFT JOIN employees pemp ON r.request_type = 'create'::text AND pemp.id = ((r.proposed_changes ->> 'employee_id'::text)::uuid)
     LEFT JOIN items pit ON r.request_type = 'create'::text AND pit.id = ((r.proposed_changes ->> 'item_id'::text)::uuid)
     LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_object('line_no', x.n, 'subcategory_id', x.subcategory_id, 'subcategory_name', ps.name, 'item_id', x.item_id, 'item_name', pli.name, 'item_is_system', pli.code IS NOT NULL, 'amount', x.amount) ORDER BY x.n) AS lines
           FROM ( SELECT t.n::integer AS n, (t.value ->> 'subcategory_id'::text)::uuid AS subcategory_id, (t.value ->> 'item_id'::text)::uuid AS item_id, (t.value ->> 'amount'::text)::bigint AS amount
                   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.proposed_changes -> 'lines'::text) = 'array'::text THEN r.proposed_changes -> 'lines'::text ELSE '[]'::jsonb END) WITH ORDINALITY t(value, n)) x
             LEFT JOIN subcategories ps ON ps.id = x.subcategory_id
             LEFT JOIN items pli ON pli.id = x.item_id) pl ON true;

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
    em.name AS employee_name,
    o.item_id,
    it.name AS item_name,
    it.code AS item_code,
    (SELECT count(*)::integer FROM public.outflow_lines ol WHERE ol.outflow_id = o.id) AS line_count
   FROM outflows o
     JOIN accounts a ON a.id = o.account_id
     JOIN categories c ON c.id = o.category_id
     JOIN subcategories s ON s.id = o.subcategory_id
     LEFT JOIN profiles p ON p.user_id = o.created_by
     LEFT JOIN employees em ON em.id = o.employee_id
     LEFT JOIN items it ON it.id = o.item_id
  WHERE o.voided_at IS NULL;

create view reporting.purchase_lines as
select
  pt.outflow_id,
  pt.line_no,
  pt.entry_date,
  date_trunc('week', pt.entry_date::timestamp)::date as week_start,
  date_trunc('month', pt.entry_date::timestamp)::date as month_start,
  pt.account_id,
  a.name as account_name,
  pt.subcategory_id,
  s.name as subcategory_name,
  pt.item_id,
  it.name as item_name,
  it.code as item_code,
  pt.amount,
  pt.is_in_out,
  o.note,
  pt.created_by,
  p.name as created_by_name
from private.outflow_parts pt
join public.outflows o on o.id = pt.outflow_id
join public.categories c on c.id = pt.category_id
join public.accounts a on a.id = pt.account_id
join public.subcategories s on s.id = pt.subcategory_id
left join public.items it on it.id = pt.item_id
left join public.profiles p on p.user_id = pt.created_by
where c.code = 'PURCHASE' and pt.voided_at is null;

create view reporting.sales_incentives as
select
  i.id as inflow_id,
  i.entry_date,
  i.week_start,
  i.month_start,
  i.account_id,
  i.account_name,
  i.subcategory_id,
  i.sales_by as sales_name,
  e.id as employee_id,
  e.name as employee_name,
  i.amount,
  r.rate,
  i.amount * r.rate / 100 as incentive
from reporting.inflows i
left join public.employees e on e.sales_subcategory_id = i.subcategory_id
left join lateral (select private.incentive_rate_at(e.id, i.entry_date) as rate) r on true
where i.category_code = 'SALES_TO';

create or replace function public.get_report_data(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'generated_at', now(),
    'kpis', private.period_kpis(p_from, p_to),
    'by_day', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'date', s.entry_date, 'revenue', s.revenue, 'cogs', s.cogs, 'gross_profit', s.gross_profit,
                 'opex', s.opex, 'other_income', s.other_income, 'other_expense', s.other_expense,
                 'net_profit', s.net_profit, 'total_inflow', s.total_inflow, 'total_outflow', s.total_outflow,
                 'net_cash_flow', s.net_cash_flow)
               order by s.entry_date), '[]'::jsonb)
        from reporting.daily_summary s
       where s.entry_date between p_from and p_to
    ),
    'by_month', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'month', m.month_start, 'revenue', m.revenue, 'cogs', m.cogs, 'gross_profit', m.gross_profit,
                 'opex', m.opex, 'other_income', m.other_income, 'other_expense', m.other_expense,
                 'net_profit', m.net_profit, 'total_inflow', m.total_inflow, 'total_outflow', m.total_outflow,
                 'net_cash_flow', m.net_cash_flow)
               order by m.month_start), '[]'::jsonb)
        from (
          select date_trunc('month', s.entry_date::timestamp)::date as month_start,
                 sum(s.revenue)::bigint as revenue, sum(s.cogs)::bigint as cogs,
                 sum(s.gross_profit)::bigint as gross_profit, sum(s.opex)::bigint as opex,
                 sum(s.other_income)::bigint as other_income, sum(s.other_expense)::bigint as other_expense,
                 sum(s.net_profit)::bigint as net_profit, sum(s.total_inflow)::bigint as total_inflow,
                 sum(s.total_outflow)::bigint as total_outflow, sum(s.net_cash_flow)::bigint as net_cash_flow
            from reporting.daily_summary s
           where s.entry_date between p_from and p_to
           group by 1
        ) m
    ),
    'breakdowns', private.period_breakdowns(p_from, p_to),
    'balances', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', a.id,
                 'name', a.name,
                 'opening', a.opening_balance + coalesce(m.before_period, 0),
                 'total_inflow', coalesce(m.total_inflow, 0),
                 'total_outflow', coalesce(m.total_outflow, 0),
                 'transfers_in', coalesce(m.transfers_in, 0),
                 'transfers_out', coalesce(m.transfers_out, 0),
                 'closing', a.opening_balance + coalesce(m.before_period, 0) + coalesce(m.in_period, 0)
               )
               order by a.sort_order, lower(a.name)), '[]'::jsonb)
        from public.accounts a
        left join lateral (
          select
            sum(l.signed_amount) filter (where l.entry_date < p_from) as before_period,
            sum(l.signed_amount) filter (where l.entry_date between p_from and p_to) as in_period,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'inflow') as total_inflow,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'outflow') as total_outflow,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'transfer_in') as transfers_in,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'transfer_out') as transfers_out
          from reporting.ledger l
          where l.account_id = a.id
        ) m on true
    ),
    'inflows', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', i.id, 'entry_date', i.entry_date, 'account_name', i.account_name,
                 'category_name', i.category_name, 'subcategory_name', i.subcategory_name,
                 'sales_by', i.sales_by, 'amount', i.amount, 'note', i.note,
                 'is_in_out_total', i.is_in_out_total, 'created_by_name', i.created_by_name)
               order by i.entry_date, i.sort_at), '[]'::jsonb)
        from reporting.inflows i
       where i.entry_date between p_from and p_to
    ),
    'outflows', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', o.id, 'entry_date', o.entry_date, 'account_name', o.account_name,
                 'category_name', o.category_name, 'subcategory_name', o.subcategory_name,
                 'amount', o.amount, 'note', o.note, 'is_in_out', o.is_in_out,
                 'created_by_name', o.created_by_name,
                 'item_id', o.item_id, 'item_name', o.item_name, 'item_code', o.item_code,
                 'line_count', coalesce(ln.line_count, 0),
                 'lines', coalesce(ln.lines, '[]'::jsonb))
               order by o.entry_date, o.sort_at), '[]'::jsonb)
        from reporting.outflows o
        left join private.outflow_lines_between(p_from, p_to) ln on ln.outflow_id = o.id
       where o.entry_date between p_from and p_to
    ),
    'transfers', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', t.id, 'entry_date', t.entry_date, 'source_account_name', t.source_account_name,
                 'destination_account_name', t.destination_account_name, 'amount', t.amount,
                 'note', t.note, 'created_by_name', t.created_by_name)
               order by t.entry_date, t.sort_at), '[]'::jsonb)
        from reporting.transfers t
       where t.entry_date between p_from and p_to
    )
  );
end;
$$;

create or replace function private.period_breakdowns(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'inflow_by_category', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'name', x.category_name, 'code', x.category_code,
                                  'report_group', x.report_group, 'amount', x.amount)
               order by x.amount desc, x.category_name), '[]'::jsonb)
        from (
          select i.category_id, i.category_name, i.category_code, i.report_group, sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to
           group by 1, 2, 3, 4
        ) x
    ),
    'outflow_by_category', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'name', x.category_name, 'code', x.category_code,
                                  'report_group', x.report_group, 'amount', x.amount)
               order by x.amount desc, x.category_name), '[]'::jsonb)
        from (
          select o.category_id, o.category_name, o.category_code, o.report_group, sum(o.amount)::bigint as amount
            from reporting.outflows o
           where o.entry_date between p_from and p_to
           group by 1, 2, 3, 4
        ) x
    ),
    'inflow_by_subcategory', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'category_name', x.category_name,
                                  'subcategory_id', x.subcategory_id, 'name', x.subcategory_name,
                                  'code', x.subcategory_code, 'amount', x.amount)
               order by x.amount desc, x.subcategory_name), '[]'::jsonb)
        from (
          select i.category_id, i.category_name, i.subcategory_id, i.subcategory_name, i.subcategory_code,
                 sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to
           group by 1, 2, 3, 4, 5
        ) x
    ),
    'outflow_by_subcategory', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'category_name', x.category_name,
                                  'subcategory_id', x.subcategory_id, 'name', x.subcategory_name,
                                  'code', x.subcategory_code, 'amount', x.amount)
               order by x.amount desc, x.subcategory_name), '[]'::jsonb)
        from (
          select a.category_id, c.name as category_name, a.subcategory_id, s.name as subcategory_name, s.code as subcategory_code, a.amount
            from (
              select pt.category_id, pt.subcategory_id, sum(pt.amount)::bigint as amount
                from private.outflow_parts pt
               where pt.voided_at is null and pt.entry_date between p_from and p_to
               group by 1, 2
            ) a
            join public.categories c on c.id = a.category_id
            join public.subcategories s on s.id = a.subcategory_id
        ) x
    ),
    'sales_by', (
      select coalesce(jsonb_agg(
               jsonb_build_object('subcategory_id', x.subcategory_id, 'name', x.sales_by, 'amount', x.amount)
               order by x.amount desc, x.sales_by), '[]'::jsonb)
        from (
          select i.subcategory_id, i.sales_by, sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to and i.sales_by is not null
           group by 1, 2
        ) x
    ),
    'by_staff', (
      select coalesce(jsonb_agg(
               jsonb_build_object('user_id', x.user_id, 'name', coalesce(x.name, 'Sistem'),
                                  'total_inflow', x.total_inflow, 'total_outflow', x.total_outflow,
                                  'entries', x.entries)
               order by x.total_inflow desc, x.name), '[]'::jsonb)
        from (
          select m.created_by as user_id, m.created_by_name as name,
                 coalesce(sum(m.amount) filter (where m.direction = 'inflow'), 0)::bigint as total_inflow,
                 coalesce(sum(m.amount) filter (where m.direction = 'outflow'), 0)::bigint as total_outflow,
                 count(*) as entries
            from (
              select i.created_by, i.created_by_name, 'inflow'::text as direction, i.amount
                from reporting.inflows i
               where i.entry_date between p_from and p_to and not i.is_in_out_total
              union all
              select o.created_by, o.created_by_name, 'outflow', o.amount
                from reporting.outflows o
               where o.entry_date between p_from and p_to
            ) m
           group by 1, 2
        ) x
    )
  )
$$;

create or replace function private.period_purchase_by_item(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'item_id', x.item_id, 'item_name', it.name, 'item_code', it.code,
               'subcategory_name', s.name, 'count', x.entries, 'total', x.total
             )
             order by x.total desc, it.name, s.name, x.item_id
           ),
           '[]'::jsonb
         )
    from (
      select pt.item_id, pt.subcategory_id, count(distinct pt.outflow_id)::integer as entries, sum(pt.amount)::bigint as total
        from private.outflow_parts pt
        join public.categories c on c.id = pt.category_id and c.code = 'PURCHASE'
       where pt.voided_at is null and pt.entry_date between p_from and p_to
       group by 1, 2
    ) x
    join public.subcategories s on s.id = x.subcategory_id
    join public.items it on it.id = x.item_id
$$;

create function private.period_sales_performance(p_from date, p_to date, p_prev_from date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sales as (
    select i.subcategory_id, i.entry_date, i.amount
      from public.inflows i
      join public.categories c on c.id = i.category_id and c.code = 'SALES_TO'
     where i.voided_at is null and i.entry_date between p_prev_from and p_to
  ),
  agg as (
    select s.subcategory_id,
           coalesce(sum(s.amount) filter (where s.entry_date >= p_from), 0)::bigint as amount,
           (count(*) filter (where s.entry_date >= p_from))::integer as entries,
           coalesce(sum(s.amount) filter (where s.entry_date < p_from), 0)::bigint as previous_amount
      from sales s
     group by s.subcategory_id
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'subcategory_id', a.subcategory_id,
               'sales_name', sc.name,
               'employee_id', e.id,
               'employee_name', e.name,
               'amount', a.amount,
               'count', a.entries,
               'previous_amount', a.previous_amount,
               'rate', case when e.id is not null then private.incentive_rate_at(e.id, p_to) end,
               'incentive', case when has.rated then coalesce(inc.total, 0) end,
               'rate_changed', coalesce(chg.changed, false)
             )
             order by a.amount desc, sc.name, a.subcategory_id
           ),
           '[]'::jsonb
         )
    from agg a
    join public.subcategories sc on sc.id = a.subcategory_id
    left join public.employees e on e.sales_subcategory_id = a.subcategory_id
    left join lateral (
      select exists (select 1 from public.employee_incentive_rates r where r.employee_id = e.id) as rated
    ) has on true
    left join lateral (
      select round(sum(d.amount * private.incentive_rate_at(e.id, d.entry_date)) / 100)::bigint as total
        from (
          select s.entry_date, sum(s.amount) as amount
            from sales s
           where s.subcategory_id = a.subcategory_id and s.entry_date >= p_from
           group by s.entry_date
        ) d
    ) inc on has.rated
    left join lateral (
      select exists (
               select 1
                 from public.employee_incentive_rates r
                where r.employee_id = e.id and r.effective_from > p_from and r.effective_from <= p_to
                  and r.rate is distinct from private.incentive_rate_at(e.id, r.effective_from - 1)
             ) as changed
    ) chg on e.id is not null
$$;

create function private.period_breakdown(p_from date, p_to date, p_prev_from date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with parts as materialized (
    select 'inflow'::text as kind, i.id as entry_id, i.entry_date, i.category_id, i.subcategory_id, null::uuid as item_id, i.amount, false as is_line
      from public.inflows i
     where i.voided_at is null and i.entry_date between p_prev_from and p_to
    union all
    select 'outflow', pt.outflow_id, pt.entry_date, pt.category_id, pt.subcategory_id, pt.item_id, pt.amount, pt.is_line
      from private.outflow_parts pt
     where pt.voided_at is null and pt.entry_date between p_prev_from and p_to
  ),
  -- Rows that are their own entry count with count(*); only the lines of one entry can share a node.
  partial as (
    select s.kind, s.category_id, s.subcategory_id, s.item_id, grouping(s.subcategory_id, s.item_id) as g,
           coalesce(sum(s.amount) filter (where s.entry_date >= p_from), 0) as amount,
           count(*) filter (where s.entry_date >= p_from) as entries,
           coalesce(sum(s.amount) filter (where s.entry_date < p_from), 0) as previous_amount,
           count(*) filter (where s.entry_date < p_from) as previous_entries
      from parts s
     where not s.is_line
     group by grouping sets (
       (s.kind, s.category_id),
       (s.kind, s.category_id, s.subcategory_id),
       (s.kind, s.category_id, s.subcategory_id, s.item_id)
     )
    union all
    select s.kind, s.category_id, s.subcategory_id, s.item_id, grouping(s.subcategory_id, s.item_id),
           coalesce(sum(s.amount) filter (where s.entry_date >= p_from), 0),
           count(distinct s.entry_id) filter (where s.entry_date >= p_from),
           coalesce(sum(s.amount) filter (where s.entry_date < p_from), 0),
           count(distinct s.entry_id) filter (where s.entry_date < p_from)
      from parts s
     where s.is_line
     group by grouping sets (
       (s.kind, s.category_id),
       (s.kind, s.category_id, s.subcategory_id),
       (s.kind, s.category_id, s.subcategory_id, s.item_id)
     )
  ),
  nodes as (
    select x.kind, x.category_id, x.subcategory_id, x.item_id,
           case x.g when 3 then 1 when 1 then 2 else 3 end as level_rank,
           sum(x.amount)::bigint as amount,
           sum(x.entries)::integer as entries,
           sum(x.previous_amount)::bigint as previous_amount,
           sum(x.previous_entries)::integer as previous_entries
      from partial x
     where not (x.g = 0 and x.item_id is null)
     group by x.kind, x.category_id, x.subcategory_id, x.item_id, x.g
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'level', case n.level_rank when 1 then 'category' when 2 then 'subcategory' else 'item' end,
               'kind', n.kind,
               'category_id', n.category_id,
               'category_name', c.name,
               'category_code', c.code,
               'subcategory_id', n.subcategory_id,
               'subcategory_name', s.name,
               'item_id', n.item_id,
               'item_name', it.name,
               'item_is_system', coalesce(it.is_system, false),
               'amount', n.amount,
               'count', n.entries,
               'previous_amount', n.previous_amount,
               'previous_count', n.previous_entries
             )
             order by n.kind, n.level_rank, n.amount desc, c.name, s.name, it.name, n.category_id, n.subcategory_id, n.item_id
           ),
           '[]'::jsonb
         )
    from nodes n
    join public.categories c on c.id = n.category_id
    left join public.subcategories s on s.id = n.subcategory_id
    left join public.items it on it.id = n.item_id
   where n.amount > 0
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
    'by_employee', private.period_by_employee(p_from, p_to),
    'purchase_by_item', private.period_purchase_by_item(p_from, p_to),
    'sales_performance', private.period_sales_performance(p_from, p_to, v_prev_from),
    'breakdown', private.period_breakdown(p_from, p_to, v_prev_from)
  );
end;
$$;

create function public.get_dashboard_focus(
  p_from date,
  p_to date,
  p_kind text,
  p_category_id uuid,
  p_subcategory_id uuid default null,
  p_item_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prev_from date;
  v_category_code text;
  v_result jsonb;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  select c.code into v_category_code from public.categories c where c.id = p_category_id and c.kind = p_kind;
  if p_kind is null or p_kind not in ('inflow', 'outflow') or not found then
    raise exception 'invalid_request';
  end if;
  if p_subcategory_id is not null
     and not exists (select 1 from public.subcategories s where s.id = p_subcategory_id and s.category_id = p_category_id) then
    raise exception 'invalid_request';
  end if;
  if p_item_id is not null
     and (p_subcategory_id is null
          or v_category_code is distinct from 'PURCHASE'
          or not exists (select 1 from public.items i where i.id = p_item_id and i.subcategory_id = p_subcategory_id)) then
    raise exception 'invalid_request';
  end if;

  v_prev_from := p_from - (p_to - p_from + 1);

  with sel as (
    select x.entry_id, x.entry_date, x.account_id, sum(x.amount)::bigint as amount
      from (
        select i.id as entry_id, i.entry_date, i.account_id, i.amount
          from reporting.inflows i
         where p_kind = 'inflow' and i.entry_date between v_prev_from and p_to
           and i.category_id = p_category_id and (p_subcategory_id is null or i.subcategory_id = p_subcategory_id)
        union all
        select o.id, o.entry_date, o.account_id, o.amount
          from reporting.outflows o
         where p_kind = 'outflow' and p_subcategory_id is null and o.entry_date between v_prev_from and p_to
           and o.category_id = p_category_id
        union all
        select pt.outflow_id, pt.entry_date, pt.account_id, pt.amount
          from private.outflow_parts pt
         where p_kind = 'outflow' and p_subcategory_id is not null and pt.voided_at is null
           and pt.entry_date between v_prev_from and p_to
           and pt.category_id = p_category_id and pt.subcategory_id = p_subcategory_id
           and (p_item_id is null or pt.item_id = p_item_id)
      ) x
     group by x.entry_id, x.entry_date, x.account_id
  )
  select jsonb_build_object(
           'daily', (
             select coalesce(jsonb_agg(
                      jsonb_build_object('date', d.entry_date, 'amount', d.amount, 'count', d.entries)
                      order by d.entry_date), '[]'::jsonb)
               from (
                 select s.entry_date, sum(s.amount)::bigint as amount, count(*)::integer as entries
                   from sel s where s.entry_date >= p_from
                  group by s.entry_date
               ) d
           ),
           'previous_total', coalesce((select sum(s.amount) from sel s where s.entry_date < p_from), 0)::bigint,
           'previous_count', (select count(*) from sel s where s.entry_date < p_from)::integer,
           'by_account', (
             select coalesce(jsonb_agg(
                      jsonb_build_object('account_id', b.account_id, 'name', a.name, 'amount', b.amount, 'count', b.entries)
                      order by b.amount desc, a.name, b.account_id), '[]'::jsonb)
               from (
                 select s.account_id, sum(s.amount)::bigint as amount, count(*)::integer as entries
                   from sel s where s.entry_date >= p_from
                  group by s.account_id
               ) b
               join public.accounts a on a.id = b.account_id
           ),
           'largest', (
             select jsonb_build_object('entry_date', s.entry_date, 'amount', s.amount, 'account_name', a.name)
               from sel s
               join public.accounts a on a.id = s.account_id
              where s.entry_date >= p_from
              order by s.amount desc, s.entry_date, s.entry_id
              limit 1
           )
         )
    into v_result;

  return v_result;
end;
$$;

create or replace function public.delete_item(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.items;
begin
  perform private.require_manager();

  select * into v_row from public.items i where i.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_row.is_system then
    raise exception 'system_row';
  end if;
  if exists (select 1 from public.outflows o where o.item_id = p_id)
     or exists (select 1 from public.outflow_lines l where l.item_id = p_id) then
    raise exception 'in_use';
  end if;

  delete from public.items where id = p_id;
end;
$$;

create or replace function public.delete_subcategory(p_id uuid)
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
     or exists (select 1 from public.outflows o where o.subcategory_id = p_id)
     or exists (select 1 from public.outflow_lines l where l.subcategory_id = p_id)
     or exists (select 1 from public.employees e where e.sales_subcategory_id = p_id) then
    raise exception 'in_use';
  end if;

  delete from public.subcategories where id = p_id;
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
                                  or exists (select 1 from public.outflow_lines l where l.subcategory_id = s.id)
                                  or exists (select 1 from public.employees e where e.sales_subcategory_id = s.id)
                                ),
                                'items', (
                                  select coalesce(
                                           jsonb_agg(
                                             jsonb_build_object(
                                               'id', it.id,
                                               'name', it.name,
                                               'code', it.code,
                                               'is_system', it.is_system,
                                               'is_active', it.is_active,
                                               'sort_order', it.sort_order,
                                               'version', it.version,
                                               'in_use', (
                                                 exists (select 1 from public.outflows o where o.item_id = it.id)
                                                 or exists (select 1 from public.outflow_lines l where l.item_id = it.id)
                                               )
                                             )
                                             order by it.sort_order, lower(it.name)
                                           ),
                                           '[]'::jsonb
                                         )
                                    from public.items it
                                   where it.subcategory_id = s.id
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

revoke all on function public.save_employee(uuid, integer, text, text, uuid, boolean, uuid, boolean, numeric) from public, anon;
revoke all on function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid, jsonb) from public, anon;
revoke all on function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid, jsonb) from public, anon;
revoke all on function public.get_dashboard_focus(date, date, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.save_employee(uuid, integer, text, text, uuid, boolean, uuid, boolean, numeric) to authenticated;
grant execute on function public.create_outflow(uuid, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid, jsonb) to authenticated;
grant execute on function public.update_outflow(uuid, integer, date, uuid, uuid, uuid, bigint, text, boolean, uuid, uuid, jsonb) to authenticated;
grant execute on function public.get_dashboard_focus(date, date, text, uuid, uuid, uuid) to authenticated;
