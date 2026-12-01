-- The only place the PPN rate is defined on the server; invoices store the rate they were issued with.
create function private.invoice_tax_rate()
returns numeric
language sql
immutable
parallel safe
set search_path = ''
as $$ select 11::numeric $$;

create function private.clean_phone(p_value text, p_required boolean default false)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_value text := nullif(btrim(p_value, E' \t\r\n'), '');
begin
  if v_value is null then
    if p_required then
      raise exception 'invalid_phone';
    end if;
    return null;
  end if;
  if char_length(v_value) not between 6 and 20
     or v_value !~ '^[+(]?[0-9][0-9() -]*$'
     or char_length(regexp_replace(v_value, '[^0-9]', '', 'g')) < 6 then
    raise exception 'invalid_phone';
  end if;
  return v_value;
end;
$$;

create function private.clean_image(p_value text, p_max_chars integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null then
    return null;
  end if;
  if char_length(p_value) > p_max_chars
     or p_value !~ '^data:image/(png;base64,iVBORw0KGgo|jpeg;base64,/9j/)[A-Za-z0-9+/]*={0,2}$' then
    raise exception 'invalid_text';
  end if;
  return p_value;
end;
$$;

create function private.customer_json(p_row public.customers)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'name', p_row.name,
    'address', p_row.address,
    'phone', p_row.phone,
    'note', p_row.note,
    'is_active', p_row.is_active,
    'version', p_row.version,
    'created_at', p_row.created_at,
    'updated_at', p_row.updated_at,
    'invoice_count', (select count(*) from public.invoices i where i.customer_id = p_row.id)
  )
$$;

create function private.company_json(p_row public.company_profile)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'name', p_row.name,
    'address', p_row.address,
    'phone', p_row.phone,
    'email', p_row.email,
    'logo_data_url', p_row.logo_data_url,
    'version', p_row.version,
    'updated_at', p_row.updated_at
  )
$$;

create function private.invoice_json(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(i)
    || jsonb_build_object(
      'created_by_name', cp.name,
      'voided_by_name', vp.name,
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
  where i.id = p_id
$$;

create function public.list_customers(p_include_archived boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return (
    select coalesce(jsonb_agg(private.customer_json(c) order by lower(c.name), c.id), '[]'::jsonb)
      from public.customers c
     where coalesce(p_include_archived, false) or c.is_active
  );
end;
$$;

create function public.get_customer(p_id uuid)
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
                   'status', r.status
                 )
                 order by r.invoice_date desc, r.number desc
               ),
               '[]'::jsonb
             )
        from (
          select i.id, i.number, i.invoice_date, i.grand_total, i.status
            from public.invoices i
           where i.customer_id = p_id
           order by i.invoice_date desc, i.number desc
           limit 5
        ) r
    )
  );
end;
$$;

create function public.save_customer(
  p_id uuid,
  p_expected_version integer,
  p_name text,
  p_address text,
  p_phone text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_address text;
  v_phone text;
  v_note text;
  v_current public.customers;
  v_row public.customers;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 120, true);
  v_address := private.clean_text(p_address, 500, true);
  v_phone := private.clean_phone(p_phone, true);
  v_note := private.clean_text(p_note, 500);

  if p_id is null then
    insert into public.customers (name, address, phone, note)
    values (v_name, v_address, v_phone, v_note)
    returning * into v_row;
  else
    select * into v_current from public.customers c where c.id = p_id for update;
    if not found then
      raise exception 'not_editable';
    end if;
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;

    update public.customers
       set name = v_name, address = v_address, phone = v_phone, note = v_note
     where id = p_id
     returning * into v_row;
  end if;

  return private.customer_json(v_row);
end;
$$;

create function public.set_customer_active(p_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.customers;
begin
  perform private.require_manager();
  if p_active is null then
    raise exception 'invalid_text';
  end if;

  select * into v_row from public.customers c where c.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if v_row.is_active is distinct from p_active then
    update public.customers set is_active = p_active where id = p_id returning * into v_row;
  end if;

  return private.customer_json(v_row);
end;
$$;

create function public.delete_customer(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  perform 1 from public.customers c where c.id = p_id for update;
  if not found then
    raise exception 'not_editable';
  end if;
  if exists (select 1 from public.invoices i where i.customer_id = p_id) then
    raise exception 'in_use';
  end if;

  delete from public.customers where id = p_id;
end;
$$;

create function public.get_invoice_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return jsonb_build_object(
    'company', (select private.company_json(c) from public.company_profile c),
    'managers', (
      select coalesce(
               jsonb_agg(
                 jsonb_build_object(
                   'user_id', p.user_id,
                   'name', p.name,
                   'has_signature', exists (select 1 from public.manager_signatures s where s.user_id = p.user_id)
                 )
                 order by lower(p.name), p.user_id
               ),
               '[]'::jsonb
             )
        from public.profiles p
       where p.is_active and p.role = 'manager'
    )
  );
end;
$$;

create function public.save_company_profile(
  p_expected_version integer,
  p_name text,
  p_address text,
  p_phone text default null,
  p_email text default null,
  p_logo_data_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_address text;
  v_phone text;
  v_email text;
  v_logo text;
  v_current public.company_profile;
  v_row public.company_profile;
begin
  perform private.require_manager();
  v_name := private.clean_text(p_name, 120, true);
  v_address := private.clean_text(p_address, 500, true);
  v_phone := private.clean_phone(p_phone);
  v_email := private.clean_text(p_email, 254);
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid_email';
  end if;
  v_logo := private.clean_image(p_logo_data_url, 409600);

  select * into v_current from public.company_profile c where c.id for update;
  if found then
    if p_expected_version is distinct from v_current.version then
      raise exception 'version_conflict';
    end if;
    update public.company_profile
       set name = v_name, address = v_address, phone = v_phone, email = v_email, logo_data_url = v_logo
     where id
     returning * into v_row;
  else
    if p_expected_version is not null then
      raise exception 'version_conflict';
    end if;
    begin
      insert into public.company_profile (id, name, address, phone, email, logo_data_url)
      values (true, v_name, v_address, v_phone, v_email, v_logo)
      returning * into v_row;
    exception when unique_violation then
      raise exception 'version_conflict';
    end;
  end if;

  return private.company_json(v_row);
end;
$$;

create function public.save_signature(p_user_id uuid, p_image_data_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image text;
  v_name text;
begin
  perform private.require_manager();
  v_image := private.clean_image(p_image_data_url, 307200);
  if v_image is null then
    raise exception 'invalid_text';
  end if;

  select p.name into v_name
    from public.profiles p
   where p.user_id = p_user_id and p.is_active and p.role = 'manager';
  if not found then
    raise exception 'invalid_signer';
  end if;

  insert into public.manager_signatures (user_id, image_data_url)
  values (p_user_id, v_image)
  on conflict (user_id) do update set image_data_url = excluded.image_data_url;

  return jsonb_build_object('user_id', p_user_id, 'name', v_name, 'has_signature', true);
end;
$$;

create function public.delete_signature(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  delete from public.manager_signatures where user_id = p_user_id;
end;
$$;

create function public.get_signature(p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select s.image_data_url from public.manager_signatures s where s.user_id = p_user_id);
end;
$$;

-- Header keys: customer_id, invoice_date, due_date, signed_by, discount_enabled, discount_type,
-- discount_percent, discount_input, tax_enabled, shipping_enabled, shipping_amount, note.
-- Item keys: description, unit, quantity, unit_price. Resending a create with the same id returns the stored invoice.
create function public.save_invoice(p_id uuid, p_expected_version integer, p_header jsonb, p_items jsonb)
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

create function public.get_invoice(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return private.invoice_json(p_id);
end;
$$;

create function public.list_invoices(
  p_from date default null,
  p_to date default null,
  p_customer_id uuid default null,
  p_status text default null,
  p_search text default null,
  p_limit integer default 50,
  p_cursor jsonb default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_term text := nullif(btrim(p_search), '');
  v_pattern text;
  v_cursor_date date;
  v_cursor_number text;
  v_rows jsonb;
  v_more boolean;
  v_last jsonb;
begin
  perform private.require_manager();
  if p_status is not null and p_status not in ('active', 'void') then
    raise exception 'invalid_text';
  end if;
  if p_cursor is not null then
    if jsonb_typeof(p_cursor) is distinct from 'object' then
      raise exception 'invalid_text';
    end if;
    v_cursor_date := private.json_date(p_cursor, 'invoice_date');
    v_cursor_number := p_cursor ->> 'number';
    if v_cursor_date is null or v_cursor_number is null then
      raise exception 'invalid_text';
    end if;
  end if;
  if v_term is not null then
    v_pattern := '%' || replace(replace(replace(left(v_term, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with page as (
    select i.id, i.number, i.invoice_date, i.due_date, i.customer_id, i.customer_name, i.grand_total,
           i.status, i.version, i.created_at, i.voided_at
      from public.invoices i
     where (p_from is null or i.invoice_date >= p_from)
       and (p_to is null or i.invoice_date <= p_to)
       and (p_customer_id is null or i.customer_id = p_customer_id)
       and (p_status is null or i.status = p_status)
       and (v_pattern is null or i.number ilike v_pattern or i.customer_name ilike v_pattern)
       and (p_cursor is null or (i.invoice_date, i.number) < (v_cursor_date, v_cursor_number))
     order by i.invoice_date desc, i.number desc
     limit v_limit + 1
  ),
  ranked as (
    select p.*, row_number() over (order by p.invoice_date desc, p.number desc) as rn from page p
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'number', r.number,
          'invoice_date', r.invoice_date,
          'due_date', r.due_date,
          'customer_id', r.customer_id,
          'customer_name', r.customer_name,
          'grand_total', r.grand_total,
          'status', r.status,
          'version', r.version,
          'created_at', r.created_at,
          'voided_at', r.voided_at
        )
        order by r.rn
      ) filter (where r.rn <= v_limit),
      '[]'::jsonb
    ),
    coalesce(max(r.rn) > v_limit, false),
    (array_agg(jsonb_build_object('invoice_date', r.invoice_date, 'number', r.number) order by r.rn)
      filter (where r.rn <= v_limit))[v_limit]
    into v_rows, v_more, v_last
    from ranked r;

  return jsonb_build_object('rows', v_rows, 'next_cursor', case when v_more then v_last end);
end;
$$;

create function public.void_invoice(p_id uuid, p_expected_version integer, p_reason text)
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
  if p_expected_version is distinct from v_current.version then
    raise exception 'version_conflict';
  end if;

  update public.invoices
     set status = 'void', voided_at = now(), voided_by = v_uid, void_reason = v_reason
   where id = p_id;

  return private.invoice_json(p_id);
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
         'list_customers', 'get_customer', 'save_customer', 'set_customer_active', 'delete_customer',
         'get_invoice_settings', 'save_company_profile',
         'save_signature', 'delete_signature', 'get_signature',
         'save_invoice', 'get_invoice', 'list_invoices', 'void_invoice'
       )
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end;
$$;
