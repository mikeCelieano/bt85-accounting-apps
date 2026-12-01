-- Direct writes: staff may only use today's date.
create or replace function private.assert_entry_date(p_date date, p_is_manager boolean)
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
  if not p_is_manager and p_date <> private.today_local() then
    raise exception 'not_today';
  end if;
end;
$$;

-- Change requests: any past date inside the staff window.
create function private.assert_request_date(p_date date, p_is_manager boolean)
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

-- Locks the entry and enforces who may change it. Staff: own entry created and dated today that they can still use.
create or replace function private.prepare_modify(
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
    or e.entry_date <> private.today_local()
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

-- Validates the proposed edit against the current entry and, when p_apply is set, writes it.
create or replace function private.merge_changes(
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
  end if;

  if p_changes ? 'entry_date' then v_date := private.json_date(p_changes, 'entry_date'); end if;
  if p_changes ? 'account_id' then v_account := private.json_uuid(p_changes, 'account_id'); end if;
  if p_changes ? 'category_id' then v_category := private.json_uuid(p_changes, 'category_id'); end if;
  if p_changes ? 'subcategory_id' then v_subcategory := private.json_uuid(p_changes, 'subcategory_id'); end if;
  if p_changes ? 'amount' then v_amount := private.json_amount(p_changes, 'amount'); end if;
  if p_changes ? 'note' then v_note := private.clean_text(p_changes ->> 'note', 500); end if;
  if p_kind = 'outflow' and p_changes ? 'is_in_out' then v_in_out := coalesce(private.json_bool(p_changes, 'is_in_out'), false); end if;

  perform private.assert_request_date(v_date, p_is_manager);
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


-- Validates a proposed new entry and returns it in canonical form. A request accepts past dates inside the staff
-- window; approval runs with manager authority and accepts any past date.
create function private.check_proposed_entry(p_kind text, p_payload jsonb, p_for_approval boolean)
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
begin
  if p_kind is null or p_kind not in ('inflow', 'outflow', 'transfer')
     or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'invalid_text';
  end if;

  v_required := case p_kind
    when 'transfer' then array['id', 'entry_date', 'source_account_id', 'destination_account_id', 'amount']
    else array['id', 'entry_date', 'account_id', 'category_id', 'subcategory_id', 'amount']
  end;
  v_allowed := v_required || case p_kind when 'outflow' then array['note', 'is_in_out'] else array['note'] end;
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
                              'amount', v_amount, 'note', v_note, 'is_in_out', v_in_out);
  end if;

  if exists (select 1 from public.transfers t where t.id = v_id) then
    raise exception 'duplicate_id';
  end if;
  return jsonb_build_object('id', v_id, 'entry_date', v_date, 'source_account_id', v_account,
                            'destination_account_id', v_account_2, 'amount', v_amount, 'note', v_note);
end;
$$;

-- Inserts a payload produced by check_proposed_entry, crediting the requester as author.
create function private.insert_proposed_entry(p_kind text, p_payload jsonb, p_author uuid)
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
    insert into public.outflows as t (id, entry_date, account_id, category_id, subcategory_id, amount, note, is_in_out)
    values ((p_payload ->> 'id')::uuid, (p_payload ->> 'entry_date')::date, (p_payload ->> 'account_id')::uuid,
            (p_payload ->> 'category_id')::uuid, (p_payload ->> 'subcategory_id')::uuid,
            (p_payload ->> 'amount')::bigint, p_payload ->> 'note', (p_payload ->> 'is_in_out')::boolean)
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

create or replace function public.decide_change_request(p_id uuid, p_approve boolean, p_note text default null)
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
  v_payload jsonb;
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

  if v_req.request_type = 'create' then
    v_payload := private.check_proposed_entry(v_req.entry_kind, v_req.proposed_changes, true);
    update public.change_requests
       set status = 'approved', decided_by = v_uid, decided_at = now(), decision_note = v_note
     where id = p_id
     returning * into v_req;
    v_entry := private.insert_proposed_entry(v_req.entry_kind, v_payload, v_req.requested_by);
    return jsonb_build_object('request', to_jsonb(v_req), 'entry', v_entry);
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

-- For create requests the entry_* columns describe the proposed entry (the entry does not exist yet).
create or replace view public.change_request_list with (security_invoker = true) as
select
  r.id,
  r.entry_kind,
  r.entry_id,
  r.request_type,
  r.proposed_changes,
  r.reason,
  r.status,
  r.entry_version,
  r.requested_by,
  rp.name as requested_by_name,
  r.requested_at,
  r.decided_by,
  dp.name as decided_by_name,
  r.decided_at,
  r.decision_note,
  case when r.request_type = 'create' then (r.proposed_changes ->> 'entry_date')::date else e.entry_date end as entry_date,
  case when r.request_type = 'create' then pa.id else e.account_id end as entry_account_id,
  case when r.request_type = 'create' then pa.name else e.account_name end as entry_account_name,
  case when r.request_type = 'create' then pc.id else e.counter_account_id end as entry_counter_account_id,
  case when r.request_type = 'create' then pc.name else e.counter_account_name end as entry_counter_account_name,
  case when r.request_type = 'create' then pcat.id else e.category_id end as entry_category_id,
  case when r.request_type = 'create' then pcat.name else e.category_name end as entry_category_name,
  case when r.request_type = 'create' then psub.id else e.subcategory_id end as entry_subcategory_id,
  case when r.request_type = 'create' then psub.name else e.subcategory_name end as entry_subcategory_name,
  case when r.request_type = 'create' then (r.proposed_changes ->> 'amount')::bigint else e.amount end as entry_amount,
  case when r.request_type = 'create' then r.proposed_changes ->> 'note' else e.note end as entry_note,
  case when r.request_type = 'create'
       then coalesce((r.proposed_changes ->> 'is_in_out')::boolean, false)
       else e.is_in_out end as entry_is_in_out,
  e.version as entry_current_version,
  e.voided_at as entry_voided_at
from public.change_requests r
join public.profiles rp on rp.user_id = r.requested_by
left join public.profiles dp on dp.user_id = r.decided_by
left join public.entry_list e on e.kind = r.entry_kind and e.id = r.entry_id
left join public.accounts pa
  on r.request_type = 'create'
 and pa.id = coalesce(r.proposed_changes ->> 'account_id', r.proposed_changes ->> 'source_account_id')::uuid
left join public.accounts pc
  on r.request_type = 'create'
 and pc.id = (r.proposed_changes ->> 'destination_account_id')::uuid
left join public.categories pcat
  on r.request_type = 'create'
 and pcat.id = (r.proposed_changes ->> 'category_id')::uuid
left join public.subcategories psub
  on r.request_type = 'create'
 and psub.id = (r.proposed_changes ->> 'subcategory_id')::uuid;
