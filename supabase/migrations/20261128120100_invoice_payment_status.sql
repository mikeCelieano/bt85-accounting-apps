alter table public.invoices
  add column paid_on date,
  add column paid_at timestamptz,
  add column paid_by uuid references public.profiles (user_id),
  add constraint invoices_paid_consistency check (
    (paid_on is null) = (paid_at is null)
    and (paid_on is null) = (paid_by is null)
    and (paid_on is null or status = 'active')
  ),
  add constraint invoices_paid_on_after_invoice check (paid_on is null or paid_on >= invoice_date);

create index invoices_paid_by_idx on public.invoices (paid_by) where paid_by is not null;
create index invoices_total_idx on public.invoices (grand_total desc, invoice_date desc, number desc);

-- Overdue is derived from the due date and never stored, so an invoice is never cancelled by the calendar.
create function private.invoice_payment_status(p_status text, p_paid_on date, p_due_date date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_status = 'void' then 'void'
    when p_paid_on is not null then 'paid'
    when p_due_date < private.today_local() then 'overdue'
    else 'unpaid'
  end
$$;

create function private.invoice_status_rank(p_status text, p_paid_on date, p_due_date date)
returns integer
language sql
stable
set search_path = ''
as $$
  select case private.invoice_payment_status(p_status, p_paid_on, p_due_date)
    when 'overdue' then 0
    when 'unpaid' then 1
    when 'paid' then 2
    else 3
  end
$$;

create or replace function private.invoice_json(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(i)
    || jsonb_build_object(
      'payment_status', private.invoice_payment_status(i.status, i.paid_on, i.due_date),
      'created_by_name', cp.name,
      'voided_by_name', vp.name,
      'paid_by_name', pp.name,
      'items', (
        select coalesce(
                 jsonb_agg(
                   jsonb_build_object(
                     'position', it.position,
                     'description', it.description,
                     'unit', it.unit,
                     'quantity', it.quantity,
                     'unit_price', it.unit_price,
                     'line_total', it.line_total
                   )
                   order by it.position
                 ),
                 '[]'::jsonb
               )
          from public.invoice_items it
         where it.invoice_id = i.id
      )
    )
  from public.invoices i
  left join public.profiles cp on cp.user_id = i.created_by
  left join public.profiles vp on vp.user_id = i.voided_by
  left join public.profiles pp on pp.user_id = i.paid_by
  where i.id = p_id
$$;

create or replace function public.get_customer(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row public.customers;
begin
  perform private.require_manager();
  select * into v_row from public.customers c where c.id = p_id;
  if not found then
    return null;
  end if;
  return private.customer_json(v_row) || jsonb_build_object(
    'recent_invoices', (
      select coalesce(
               jsonb_agg(
                 jsonb_build_object(
                   'id', r.id,
                   'number', r.number,
                   'invoice_date', r.invoice_date,
                   'grand_total', r.grand_total,
                   'status', r.status,
                   'payment_status', private.invoice_payment_status(r.status, r.paid_on, r.due_date),
                   'paid_on', r.paid_on
                 )
                 order by r.invoice_date desc, r.number desc
               ),
               '[]'::jsonb
             )
        from (
          select i.id, i.number, i.invoice_date, i.due_date, i.grand_total, i.status, i.paid_on
            from public.invoices i
           where i.customer_id = p_id
           order by i.invoice_date desc, i.number desc
           limit 5
        ) r
    )
  );
end;
$$;

-- Header keys: customer_id, invoice_date, due_date, signed_by, discount_enabled, discount_type,
-- discount_percent, discount_input, tax_enabled, shipping_enabled, shipping_amount, note.
-- Item keys: description, unit, quantity, unit_price. Resending a create with the same id returns the stored invoice.
create or replace function public.save_invoice(p_id uuid, p_expected_version integer, p_header jsonb, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_amount constant bigint := 999999999999;
  v_exists boolean;
  v_current public.invoices;
  v_company public.company_profile;
  v_customer public.customers;
  v_customer_id uuid;
  v_invoice_date date;
  v_due_date date;
  v_signed_by uuid;
  v_signer_name text;
  v_item jsonb;
  v_pos bigint;
  v_description text;
  v_unit text;
  v_qty numeric;
  v_price bigint;
  v_line numeric;
  v_rows jsonb := '[]'::jsonb;
  v_subtotal bigint := 0;
  v_discount_enabled boolean;
  v_discount_type text;
  v_discount_percent numeric(5, 2);
  v_discount_input bigint;
  v_discount_amount bigint := 0;
  v_tax_enabled boolean;
  v_tax_rate numeric := 0;
  v_tax_base bigint;
  v_tax_amount bigint := 0;
  v_shipping_enabled boolean;
  v_shipping bigint := 0;
  v_note text;
  v_period text;
  v_seq integer;
  v_number text;
begin
  perform private.require_manager();
  if p_id is null
     or jsonb_typeof(p_header) is distinct from 'object'
     or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid_text';
  end if;

  select * into v_current from public.invoices i where i.id = p_id for update;
  v_exists := found;
  if v_exists then
    if p_expected_version is null then
      return private.invoice_json(p_id);
    end if;
    if v_current.status = 'void' then
      raise exception 'already_voided';
    end if;
    if v_current.paid_on is not null then
      raise exception 'invoice_paid';
    end if;
    if p_expected_version <> v_current.version then
      raise exception 'version_conflict';
    end if;
  elsif p_expected_version is not null then
    raise exception 'not_editable';
  end if;

  select * into v_company from public.company_profile c where c.id;
  if not found then
    raise exception 'missing_company_profile';
  end if;

  v_customer_id := private.json_uuid(p_header, 'customer_id');
  select * into v_customer from public.customers c where c.id = v_customer_id for share;
  if not found or (not v_customer.is_active and v_customer_id is distinct from v_current.customer_id) then
    raise exception 'invalid_customer';
  end if;

  v_invoice_date := private.json_date(p_header, 'invoice_date');
  v_due_date := private.json_date(p_header, 'due_date');
  if v_invoice_date is null or v_due_date is null
     or v_invoice_date not between date '2000-01-01' and date '2099-12-31'
     or v_due_date > date '2099-12-31' then
    raise exception 'invalid_text';
  end if;
  if v_due_date < v_invoice_date then
    raise exception 'invalid_due_date';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception 'no_items';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'invalid_text';
  end if;

  for v_item, v_pos in
    select e.value, e.ordinality from jsonb_array_elements(p_items) with ordinality as e (value, ordinality)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'invalid_text';
    end if;
    v_description := private.clean_text(v_item ->> 'description', 200, true);
    v_unit := private.clean_text(v_item ->> 'unit', 20);

    begin
      v_qty := round((v_item ->> 'quantity')::numeric, 2);
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_quantity';
    end;
    if v_qty is null or v_qty <= 0 or v_qty > 9999999999.99 then
      raise exception 'invalid_quantity';
    end if;

    v_price := private.json_amount(v_item, 'unit_price');
    if v_price is null or v_price < 0 or v_price > c_max_amount then
      raise exception 'invalid_amount';
    end if;

    v_line := round(v_qty * v_price);
    if v_line > c_max_amount then
      raise exception 'invalid_amount';
    end if;
    v_subtotal := v_subtotal + v_line::bigint;
    if v_subtotal > c_max_amount then
      raise exception 'invalid_amount';
    end if;

    v_rows := v_rows || jsonb_build_object(
      'position', v_pos,
      'description', v_description,
      'unit', v_unit,
      'quantity', v_qty,
      'unit_price', v_price,
      'line_total', v_line::bigint
    );
  end loop;

  v_discount_enabled := coalesce(private.json_bool(p_header, 'discount_enabled'), false);
  if v_discount_enabled then
    v_discount_type := p_header ->> 'discount_type';
    if v_discount_type = 'percent' then
      begin
        v_discount_percent := round((p_header ->> 'discount_percent')::numeric, 2);
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'invalid_discount';
      end;
      if v_discount_percent is null or v_discount_percent <= 0 or v_discount_percent > 100 then
        raise exception 'invalid_discount';
      end if;
      v_discount_amount := round(v_subtotal::numeric * v_discount_percent / 100);
    elsif v_discount_type = 'amount' then
      begin
        v_discount_input := (p_header ->> 'discount_input')::bigint;
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'invalid_discount';
      end;
      if v_discount_input is null or v_discount_input <= 0 or v_discount_input > v_subtotal then
        raise exception 'invalid_discount';
      end if;
      v_discount_amount := v_discount_input;
    else
      raise exception 'invalid_discount';
    end if;
  else
    v_discount_type := null;
  end if;

  v_tax_base := v_subtotal - v_discount_amount;
  v_tax_enabled := coalesce(private.json_bool(p_header, 'tax_enabled'), false);
  if v_tax_enabled then
    v_tax_rate := private.invoice_tax_rate();
    v_tax_amount := round(v_tax_base::numeric * v_tax_rate / 100);
  end if;

  v_shipping_enabled := coalesce(private.json_bool(p_header, 'shipping_enabled'), false);
  if v_shipping_enabled then
    v_shipping := private.json_amount(p_header, 'shipping_amount');
    if v_shipping is null or v_shipping < 0 or v_shipping > c_max_amount then
      raise exception 'invalid_amount';
    end if;
  end if;

  v_note := private.clean_text(p_header ->> 'note', 1000);

  v_signed_by := private.json_uuid(p_header, 'signed_by');
  select p.name into v_signer_name
    from public.profiles p
   where p.user_id = v_signed_by and p.is_active and p.role = 'manager';
  if not found then
    raise exception 'invalid_signer';
  end if;
  if not exists (select 1 from public.manager_signatures s where s.user_id = v_signed_by) then
    raise exception 'missing_signature';
  end if;

  if not v_exists then
    begin
      v_period := to_char(v_invoice_date, 'YYYY-MM');
      insert into public.invoice_counters (period, last_value)
      values (v_period, 1)
      on conflict (period) do update set last_value = public.invoice_counters.last_value + 1
      returning last_value into v_seq;
      v_number := 'INV/' || to_char(v_invoice_date, 'YYYY') || '/' || to_char(v_invoice_date, 'MM') || '/'
        || case when v_seq < 10000 then lpad(v_seq::text, 4, '0') else v_seq::text end;

      insert into public.invoices (
        id, number, invoice_date, due_date,
        customer_id, customer_name, customer_address, customer_phone,
        company_name, company_address, company_phone,
        signed_by, signer_name,
        discount_enabled, discount_type, discount_percent, discount_input,
        tax_enabled, tax_rate, shipping_enabled, shipping_amount, note,
        subtotal, discount_amount, tax_base, tax_amount, grand_total
      ) values (
        p_id, v_number, v_invoice_date, v_due_date,
        v_customer.id, v_customer.name, v_customer.address, v_customer.phone,
        v_company.name, v_company.address, v_company.phone,
        v_signed_by, v_signer_name,
        v_discount_enabled, v_discount_type, v_discount_percent, v_discount_input,
        v_tax_enabled, v_tax_rate, v_shipping_enabled, v_shipping, v_note,
        v_subtotal, v_discount_amount, v_tax_base, v_tax_amount, v_tax_base + v_tax_amount + v_shipping
      );
    exception when unique_violation then
      if exists (select 1 from public.invoices i where i.id = p_id) then
        return private.invoice_json(p_id);
      end if;
      raise exception 'duplicate_id';
    end;
  else
    update public.invoices
       set invoice_date = v_invoice_date,
           due_date = v_due_date,
           customer_id = v_customer.id,
           customer_name = v_customer.name,
           customer_address = v_customer.address,
           customer_phone = v_customer.phone,
           company_name = v_company.name,
           company_address = v_company.address,
           company_phone = v_company.phone,
           signed_by = v_signed_by,
           signer_name = v_signer_name,
           discount_enabled = v_discount_enabled,
           discount_type = v_discount_type,
           discount_percent = v_discount_percent,
           discount_input = v_discount_input,
           tax_enabled = v_tax_enabled,
           tax_rate = v_tax_rate,
           shipping_enabled = v_shipping_enabled,
           shipping_amount = v_shipping,
           note = v_note,
           subtotal = v_subtotal,
           discount_amount = v_discount_amount,
           tax_base = v_tax_base,
           tax_amount = v_tax_amount,
           grand_total = v_tax_base + v_tax_amount + v_shipping
     where id = p_id;
    delete from public.invoice_items where invoice_id = p_id;
  end if;

  insert into public.invoice_items (invoice_id, position, description, unit, quantity, unit_price, line_total)
  select p_id, x.position, x.description, x.unit, x.quantity, x.unit_price, x.line_total
    from jsonb_to_recordset(v_rows)
      as x (position integer, description text, unit text, quantity numeric, unit_price bigint, line_total bigint);

  return private.invoice_json(p_id);
end;
$$;

create or replace function public.void_invoice(p_id uuid, p_expected_version integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
  v_reason text := private.clean_text(p_reason, 500, true);
  v_current public.invoices;
begin
  select * into v_current from public.invoices i where i.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_current.status = 'void' then
    raise exception 'already_voided';
  end if;
  if v_current.paid_on is not null then
    raise exception 'invoice_paid';
  end if;
  if p_expected_version is distinct from v_current.version then
    raise exception 'version_conflict';
  end if;

  update public.invoices
     set status = 'void', voided_at = now(), voided_by = v_uid, void_reason = v_reason
   where id = p_id;

  return private.invoice_json(p_id);
end;
$$;

create function public.mark_invoice_paid(p_id uuid, p_expected_version integer, p_paid_on date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
  v_today date := private.today_local();
  v_paid_on date := coalesce(p_paid_on, v_today);
  v_current public.invoices;
begin
  select * into v_current from public.invoices i where i.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_current.status = 'void' then
    raise exception 'already_voided';
  end if;
  if v_current.paid_on is not null then
    raise exception 'invoice_paid';
  end if;
  if p_expected_version is distinct from v_current.version then
    raise exception 'version_conflict';
  end if;
  if v_paid_on < v_current.invoice_date or v_paid_on > v_today then
    raise exception 'invalid_paid_date';
  end if;

  update public.invoices
     set paid_on = v_paid_on, paid_at = now(), paid_by = v_uid
   where id = p_id;

  return private.invoice_json(p_id);
end;
$$;

create function public.unmark_invoice_paid(p_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.invoices;
begin
  perform private.require_manager();
  select * into v_current from public.invoices i where i.id = p_id for update;
  if not found or v_current.paid_on is null then
    raise exception 'not_editable';
  end if;
  if p_expected_version is distinct from v_current.version then
    raise exception 'version_conflict';
  end if;

  update public.invoices
     set paid_on = null, paid_at = null, paid_by = null
   where id = p_id;

  return private.invoice_json(p_id);
end;
$$;

drop function public.list_invoices(date, date, uuid, text, text, integer, jsonb);

-- Keyset paging: the cursor is the last row's invoice_date, number, grand_total and status rank; each sort reads only its own keys.
-- Ties break on invoice_date then number, in the sort's direction (newest first for the status sort).
create function public.list_invoices(
  p_from date default null,
  p_to date default null,
  p_customer_id uuid default null,
  p_status text default null,
  p_search text default null,
  p_limit integer default 50,
  p_cursor jsonb default null,
  p_sort text default 'date_desc'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_rank constant text := 'private.invoice_status_rank(i.status, i.paid_on, i.due_date)';
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_sort text := coalesce(p_sort, 'date_desc');
  v_term text := nullif(btrim(p_search), '');
  v_pattern text;
  v_status_filter text;
  v_order text;
  v_after text := 'true';
  v_date date;
  v_number text;
  v_total bigint;
  v_rank integer;
  v_rows jsonb := '[]'::jsonb;
  v_next jsonb;
  v_more boolean := false;
  v_count integer := 0;
  r record;
begin
  perform private.require_manager();
  if p_status is not null and p_status not in ('unpaid', 'overdue', 'paid', 'void') then
    raise exception 'invalid_text';
  end if;
  if v_sort not in ('date_desc', 'date_asc', 'total_desc', 'total_asc', 'status') then
    raise exception 'invalid_text';
  end if;

  v_status_filter := case p_status
    when 'unpaid' then 'i.status = ''active'' and i.paid_on is null'
    when 'overdue' then 'i.status = ''active'' and i.paid_on is null and i.due_date < $6'
    when 'paid' then 'i.paid_on is not null'
    when 'void' then 'i.status = ''void'''
    else 'true'
  end;

  v_order := case v_sort
    when 'date_desc' then 'i.invoice_date desc, i.number desc'
    when 'date_asc' then 'i.invoice_date, i.number'
    when 'total_desc' then 'i.grand_total desc, i.invoice_date desc, i.number desc'
    when 'total_asc' then 'i.grand_total, i.invoice_date, i.number'
    else c_rank || ', i.invoice_date desc, i.number desc'
  end;

  if p_cursor is not null then
    if jsonb_typeof(p_cursor) is distinct from 'object' then
      raise exception 'invalid_text';
    end if;
    v_date := private.json_date(p_cursor, 'invoice_date');
    v_number := p_cursor ->> 'number';
    begin
      v_total := (p_cursor ->> 'grand_total')::bigint;
      v_rank := (p_cursor ->> 'rank')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_text';
    end;
    if v_date is null or v_number is null
       or (v_sort in ('total_desc', 'total_asc') and v_total is null)
       or (v_sort = 'status' and v_rank is null) then
      raise exception 'invalid_text';
    end if;

    v_after := case v_sort
      when 'date_desc' then '(i.invoice_date, i.number) < ($7, $8)'
      when 'date_asc' then '(i.invoice_date, i.number) > ($7, $8)'
      when 'total_desc' then '(i.grand_total, i.invoice_date, i.number) < ($9, $7, $8)'
      when 'total_asc' then '(i.grand_total, i.invoice_date, i.number) > ($9, $7, $8)'
      else '(' || c_rank || ' > $10 or (' || c_rank || ' = $10 and (i.invoice_date, i.number) < ($7, $8)))'
    end;
  end if;

  if v_term is not null then
    v_pattern := '%' || replace(replace(replace(left(v_term, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  for r in execute format(
    $sql$
    select i.id, i.number, i.invoice_date, i.due_date, i.customer_id, i.customer_name, i.grand_total,
           i.status, i.paid_on, i.version, i.created_at, i.voided_at,
           private.invoice_payment_status(i.status, i.paid_on, i.due_date) as payment_status,
           %3$s as status_rank
      from public.invoices i
     where ($1 is null or i.invoice_date >= $1)
       and ($2 is null or i.invoice_date <= $2)
       and ($3 is null or i.customer_id = $3)
       and ($4 is null or i.number ilike $4 or i.customer_name ilike $4)
       and (%1$s)
       and (%2$s)
     order by %4$s
     limit $5
    $sql$,
    v_status_filter, v_after, c_rank, v_order
  ) using p_from, p_to, p_customer_id, v_pattern, v_limit + 1, private.today_local(), v_date, v_number, v_total, v_rank
  loop
    v_count := v_count + 1;
    if v_count > v_limit then
      v_more := true;
      exit;
    end if;
    v_rows := v_rows || jsonb_build_object(
      'id', r.id,
      'number', r.number,
      'invoice_date', r.invoice_date,
      'due_date', r.due_date,
      'customer_id', r.customer_id,
      'customer_name', r.customer_name,
      'grand_total', r.grand_total,
      'status', r.status,
      'payment_status', r.payment_status,
      'paid_on', r.paid_on,
      'version', r.version,
      'created_at', r.created_at,
      'voided_at', r.voided_at
    );
    v_next := jsonb_build_object(
      'invoice_date', r.invoice_date,
      'number', r.number,
      'grand_total', r.grand_total,
      'rank', r.status_rank
    );
  end loop;

  return jsonb_build_object('rows', v_rows, 'next_cursor', case when v_more then v_next end);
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
       and p.proname in ('list_invoices', 'mark_invoice_paid', 'unmark_invoice_paid')
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end;
$$;
