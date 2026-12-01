create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active
  )
$$;

create function private.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.role = 'manager'
  )
$$;

create function private.can_use_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = auth.uid()
      and p.is_active
      and (
        p.role = 'manager'
        or exists (
          select 1 from public.account_access a
          where a.user_id = p.user_id and a.account_id = p_account_id
        )
      )
  )
$$;

create function private.set_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_actor uuid := private.actor_id();
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := v_actor;
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  new.updated_by := v_actor;
  return new;
end;
$$;

create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_row_id text;
begin
  select string_agg(v_row ->> k.key, ':' order by k.ord)
    into v_row_id
    from unnest(tg_argv) with ordinality as k (key, ord);

  insert into private.audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (tg_table_name, v_row_id, tg_op, v_old, v_new, private.actor_id());

  return null;
end;
$$;

create function private.block_audit_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

create trigger audit_log_append_only
  before update or delete on private.audit_log
  for each row execute function private.block_audit_log_changes();

create trigger audit_log_no_truncate
  before truncate on private.audit_log
  for each statement execute function private.block_audit_log_changes();

create trigger profiles_set_audit_fields
  before insert or update on public.profiles
  for each row execute function private.set_audit_fields();
create trigger accounts_set_audit_fields
  before insert or update on public.accounts
  for each row execute function private.set_audit_fields();
create trigger categories_set_audit_fields
  before insert or update on public.categories
  for each row execute function private.set_audit_fields();
create trigger subcategories_set_audit_fields
  before insert or update on public.subcategories
  for each row execute function private.set_audit_fields();
create trigger inflows_set_audit_fields
  before insert or update on public.inflows
  for each row execute function private.set_audit_fields();
create trigger outflows_set_audit_fields
  before insert or update on public.outflows
  for each row execute function private.set_audit_fields();
create trigger transfers_set_audit_fields
  before insert or update on public.transfers
  for each row execute function private.set_audit_fields();

create trigger profiles_audit_log
  after insert or update or delete on public.profiles
  for each row execute function private.audit_row('user_id');
create trigger accounts_audit_log
  after insert or update or delete on public.accounts
  for each row execute function private.audit_row('id');
create trigger account_access_audit_log
  after insert or update or delete on public.account_access
  for each row execute function private.audit_row('user_id', 'account_id');
create trigger categories_audit_log
  after insert or update or delete on public.categories
  for each row execute function private.audit_row('id');
create trigger subcategories_audit_log
  after insert or update or delete on public.subcategories
  for each row execute function private.audit_row('id');
create trigger inflows_audit_log
  after insert or update or delete on public.inflows
  for each row execute function private.audit_row('id');
create trigger outflows_audit_log
  after insert or update or delete on public.outflows
  for each row execute function private.audit_row('id');
create trigger transfers_audit_log
  after insert or update or delete on public.transfers
  for each row execute function private.audit_row('id');
create trigger change_requests_audit_log
  after insert or update or delete on public.change_requests
  for each row execute function private.audit_row('id');

create function private.add_others_subcategory()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.subcategories (category_id, name, code, is_system, sort_order)
  values (new.id, 'Lainnya', 'OTHERS', true, 1000);
  return null;
end;
$$;

create trigger categories_add_others
  after insert on public.categories
  for each row execute function private.add_others_subcategory();

create function private.guard_categories()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'system_row';
    end if;
    return old;
  end if;

  if new.code is distinct from old.code or new.is_system is distinct from old.is_system then
    raise exception 'system_row';
  end if;
  if new.kind is distinct from old.kind then
    raise exception '%', case when old.is_system then 'system_row' else 'invalid_category' end;
  end if;
  if old.is_system and (new.report_group is distinct from old.report_group or not new.is_active) then
    raise exception 'system_row';
  end if;
  return new;
end;
$$;

create trigger categories_guard
  before update or delete on public.categories
  for each row execute function private.guard_categories();

create function private.guard_subcategories()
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

create trigger subcategories_guard
  before insert or update or delete on public.subcategories
  for each row execute function private.guard_subcategories();

create function private.guard_default_account()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.accounts where is_default) <> 1 then
    raise exception 'system_row';
  end if;
  return null;
end;
$$;

create constraint trigger accounts_exactly_one_default
  after insert or update or delete on public.accounts
  deferrable initially deferred
  for each row execute function private.guard_default_account();

-- In-Out total rows are maintained only by sync_in_out_total(), which raises the app.in_out_sync flag
-- for the duration of its own writes.
create function private.guard_in_out_total()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_touches_total boolean := case tg_op
    when 'INSERT' then new.is_in_out_total
    when 'DELETE' then old.is_in_out_total
    else old.is_in_out_total or new.is_in_out_total
  end;
begin
  if v_touches_total and coalesce(current_setting('app.in_out_sync', true), '') <> 'on' then
    raise exception 'not_editable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger inflows_guard_in_out_total
  before insert or update or delete on public.inflows
  for each row execute function private.guard_in_out_total();

create function private.sync_in_out_total(p_account_id uuid, p_entry_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_first timestamptz;
  v_sort_at timestamptz;
  v_existing public.inflows;
  v_has_existing boolean;
  v_category_id uuid;
  v_subcategory_id uuid;
begin
  -- Concurrent saves for the same kas and day queue here; the total is rebuilt from the
  -- outflows each time, so the order in which they commit cannot corrupt it.
  perform pg_advisory_xact_lock(
    hashtextextended('in_out_total:' || p_account_id::text || ':' || p_entry_date::text, 0)
  );

  select coalesce(sum(o.amount), 0), min(o.sort_at)
    into v_total, v_first
    from public.outflows o
   where o.account_id = p_account_id
     and o.entry_date = p_entry_date
     and o.is_in_out
     and o.voided_at is null;

  select * into v_existing
    from public.inflows i
   where i.account_id = p_account_id and i.entry_date = p_entry_date and i.is_in_out_total
   for update;
  v_has_existing := found;

  perform set_config('app.in_out_sync', 'on', true);

  if v_total = 0 then
    if v_has_existing and v_existing.voided_at is null then
      update public.inflows
         set voided_at = now(), voided_by = private.actor_id(), void_reason = 'Tidak ada transaksi In-Out'
       where id = v_existing.id;
    end if;
  else
    v_sort_at := v_first - interval '1 microsecond';
    if v_has_existing then
      if v_existing.amount <> v_total or v_existing.sort_at <> v_sort_at or v_existing.voided_at is not null then
        update public.inflows
           set amount = v_total, sort_at = v_sort_at, voided_at = null, voided_by = null, void_reason = null
         where id = v_existing.id;
      end if;
    else
      select c.id, s.id into v_category_id, v_subcategory_id
        from public.subcategories s
        join public.categories c on c.id = s.category_id
       where s.code = 'IN_OUT';
      if v_subcategory_id is null then
        raise exception 'system_row';
      end if;
      insert into public.inflows (id, entry_date, account_id, category_id, subcategory_id, amount, is_in_out_total, sort_at)
      values (gen_random_uuid(), p_entry_date, p_account_id, v_category_id, v_subcategory_id, v_total, true, v_sort_at);
    end if;
  end if;

  perform set_config('app.in_out_sync', '', true);
end;
$$;

create function private.outflows_sync_in_out()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.is_in_out then
      perform private.sync_in_out_total(new.account_id, new.entry_date);
    end if;
  elsif tg_op = 'DELETE' then
    if old.is_in_out then
      perform private.sync_in_out_total(old.account_id, old.entry_date);
    end if;
  elsif (old.is_in_out or new.is_in_out)
    and (old.account_id, old.entry_date, old.amount, old.is_in_out, old.voided_at is null)
        is distinct from (new.account_id, new.entry_date, new.amount, new.is_in_out, new.voided_at is null)
  then
    -- Fixed lock order keeps two moves between the same keys from deadlocking.
    if (old.account_id, old.entry_date) = (new.account_id, new.entry_date) then
      perform private.sync_in_out_total(new.account_id, new.entry_date);
    elsif (old.account_id, old.entry_date) < (new.account_id, new.entry_date) then
      perform private.sync_in_out_total(old.account_id, old.entry_date);
      perform private.sync_in_out_total(new.account_id, new.entry_date);
    else
      perform private.sync_in_out_total(new.account_id, new.entry_date);
      perform private.sync_in_out_total(old.account_id, old.entry_date);
    end if;
  end if;
  return null;
end;
$$;

create trigger outflows_sync_in_out
  after insert or update or delete on public.outflows
  for each row execute function private.outflows_sync_in_out();

create function private.stale_change_requests()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.change_requests
     set status = 'stale', decided_at = now()
   where entry_kind = tg_argv[0]
     and entry_id = new.id
     and status = 'pending'
     and entry_version <> new.version;
  return null;
end;
$$;

create trigger inflows_stale_change_requests
  after update on public.inflows
  for each row when (old.version is distinct from new.version)
  execute function private.stale_change_requests('inflow');
create trigger outflows_stale_change_requests
  after update on public.outflows
  for each row when (old.version is distinct from new.version)
  execute function private.stale_change_requests('outflow');
create trigger transfers_stale_change_requests
  after update on public.transfers
  for each row when (old.version is distinct from new.version)
  execute function private.stale_change_requests('transfer');
