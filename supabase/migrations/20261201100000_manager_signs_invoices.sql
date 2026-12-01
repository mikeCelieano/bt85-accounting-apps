-- Some managers (the owner's master login) never sign invoices; the flag only matters for managers.
alter table public.profiles add column signs_invoices boolean not null default true;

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
   where p.user_id = v_signed_by and p.is_active and p.role = 'manager' and p.signs_invoices;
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

create or replace function public.get_invoice_settings()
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
       where p.is_active and p.role = 'manager' and p.signs_invoices
    )
  );
end;
$$;

create or replace function private.profile_admin_json(p_user_id uuid)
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
    'signs_invoices', p.signs_invoices,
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

drop function public.admin_create_profile(uuid, uuid, text, text, text, text, text, text, uuid[]);
drop function public.admin_update_profile(uuid, uuid, integer, text, text, text, text, text, text, uuid[]);

create function public.admin_create_profile(
  p_actor uuid,
  p_user_id uuid,
  p_username text,
  p_name text,
  p_phone_number text,
  p_email text,
  p_role text,
  p_note text,
  p_account_ids uuid[],
  p_signs_invoices boolean default true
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

  insert into public.profiles (user_id, username, name, phone_number, email, role, note, signs_invoices)
  values (p_user_id, p_username, p_name, v_phone, p_email, p_role, p_note, coalesce(p_signs_invoices, true));

  if p_role = 'staff' and p_account_ids is not null then
    perform private.replace_account_access(p_user_id, p_account_ids);
  end if;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
end;
$$;

-- A null p_signs_invoices leaves the flag as it is.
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
  p_account_ids uuid[],
  p_signs_invoices boolean default null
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
         email = p_email, role = p_role, note = p_note,
         signs_invoices = coalesce(p_signs_invoices, v_current.signs_invoices)
   where user_id = p_user_id;

  if p_account_ids is not null then
    perform private.replace_account_access(p_user_id, p_account_ids);
  end if;

  return private.profile_admin_json(p_user_id);
exception when unique_violation then
  raise exception 'duplicate_username';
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
     where n.nspname = 'public' and p.proname in ('admin_create_profile', 'admin_update_profile')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.signature);
    execute format('grant execute on function %s to service_role', r.signature);
  end loop;
end;
$$;
