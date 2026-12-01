-- A fresh database has no kas. The first one becomes the default; zero defaults is valid only while no kas exists.
create or replace function private.guard_default_account()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.accounts where is_default)
     or not exists (select 1 from public.accounts) then
    return null;
  end if;
  raise exception 'system_row';
end;
$$;

create or replace function public.save_account(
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
  v_first boolean;
  v_current public.accounts;
  v_row public.accounts;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 60, true);
  if p_opening_balance is null or p_opening_balance < 0 or p_opening_balance > 999999999999 then
    raise exception 'invalid_amount';
  end if;

  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('default_account', 0));
    v_first := not exists (select 1 from public.accounts a where a.is_default);
    -- The default kas must stay active, so the first kas cannot be created inactive.
    if v_first and not coalesce(p_is_active, true) then
      raise exception 'system_row';
    end if;

    insert into public.accounts (name, opening_balance, is_default, is_active, sort_order)
    values (
      v_name,
      p_opening_balance,
      v_first,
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

create or replace function public.delete_account(p_id uuid)
returns void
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
  -- The only kas may go (the database is then empty again); with other kas around the default must be handed over first.
  if v_row.is_default and exists (select 1 from public.accounts a where a.id <> p_id) then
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
