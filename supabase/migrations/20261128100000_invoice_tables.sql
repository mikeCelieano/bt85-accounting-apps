create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  phone text not null,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint customers_name_length check (char_length(name) between 1 and 120 and name = btrim(name)),
  constraint customers_address_length check (char_length(address) between 1 and 500 and address = btrim(address)),
  constraint customers_phone_format check (
    char_length(phone) between 6 and 20
    and phone ~ '^[+(]?[0-9][0-9() -]*$'
    and char_length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 6
  ),
  constraint customers_note_length check (note is null or char_length(note) <= 500)
);

create index customers_name_idx on public.customers (lower(name));
create index customers_created_by_idx on public.customers (created_by);

create table public.company_profile (
  id boolean primary key default true,
  name text not null,
  address text not null,
  phone text,
  email text,
  logo_data_url text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint company_profile_singleton check (id),
  constraint company_profile_name_length check (char_length(name) between 1 and 120 and name = btrim(name)),
  constraint company_profile_address_length check (char_length(address) between 1 and 500 and address = btrim(address)),
  constraint company_profile_phone_format check (
    phone is null
    or (
      char_length(phone) between 6 and 20
      and phone ~ '^[+(]?[0-9][0-9() -]*$'
      and char_length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 6
    )
  ),
  constraint company_profile_email_format check (
    email is null
    or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  constraint company_profile_logo_format check (
    logo_data_url is null
    or (
      char_length(logo_data_url) <= 409600
      and logo_data_url ~ '^data:image/(png;base64,iVBORw0KGgo|jpeg;base64,/9j/)[A-Za-z0-9+/]*={0,2}$'
    )
  )
);

create index company_profile_created_by_idx on public.company_profile (created_by);

create table public.manager_signatures (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  image_data_url text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint manager_signatures_image_format check (
    char_length(image_data_url) <= 307200
    and image_data_url ~ '^data:image/(png;base64,iVBORw0KGgo|jpeg;base64,/9j/)[A-Za-z0-9+/]*={0,2}$'
  )
);

create index manager_signatures_created_by_idx on public.manager_signatures (created_by);

create table public.invoice_counters (
  period text primary key,
  last_value integer not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint invoice_counters_period_format check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  constraint invoice_counters_value_range check (last_value >= 0)
);

create index invoice_counters_created_by_idx on public.invoice_counters (created_by);

create table public.invoices (
  id uuid primary key,
  number text not null,
  invoice_date date not null,
  due_date date not null,
  customer_id uuid not null references public.customers (id),
  customer_name text not null,
  customer_address text not null,
  customer_phone text not null,
  company_name text not null,
  company_address text not null,
  company_phone text,
  signed_by uuid not null references public.profiles (user_id),
  signer_name text not null,
  discount_enabled boolean not null default false,
  discount_type text,
  discount_percent numeric(5, 2),
  discount_input bigint,
  tax_enabled boolean not null default false,
  tax_rate numeric(4, 2) not null default 0,
  shipping_enabled boolean not null default false,
  shipping_amount bigint not null default 0,
  note text,
  subtotal bigint not null,
  discount_amount bigint not null default 0,
  tax_base bigint not null,
  tax_amount bigint not null default 0,
  grand_total bigint not null,
  status text not null default 'active',
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (user_id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint invoices_number_key unique (number),
  constraint invoices_number_format check (number ~ '^INV/[0-9]{4}/(0[1-9]|1[0-2])/[0-9]{4,}$'),
  constraint invoices_dates_range check (
    invoice_date between date '2000-01-01' and date '2099-12-31'
    and due_date between invoice_date and date '2099-12-31'
  ),
  constraint invoices_customer_snapshot check (
    char_length(customer_name) between 1 and 120
    and char_length(customer_address) between 1 and 500
    and char_length(customer_phone) between 6 and 20
  ),
  constraint invoices_company_snapshot check (
    char_length(company_name) between 1 and 120
    and char_length(company_address) between 1 and 500
    and (company_phone is null or char_length(company_phone) between 6 and 20)
  ),
  constraint invoices_signer_name_length check (char_length(signer_name) between 1 and 100),
  constraint invoices_discount_shape check (
    case
      when not discount_enabled then
        discount_type is null and discount_percent is null and discount_input is null and discount_amount = 0
      when discount_type is not distinct from 'percent' then
        coalesce(discount_percent > 0 and discount_percent <= 100, false)
        and discount_input is null
        and discount_amount = round(subtotal::numeric * discount_percent / 100)
      when discount_type is not distinct from 'amount' then
        discount_percent is null
        and coalesce(discount_input > 0 and discount_input = discount_amount, false)
      else false
    end
  ),
  constraint invoices_discount_within_subtotal check (discount_amount between 0 and subtotal),
  constraint invoices_tax_shape check (
    case
      when tax_enabled then tax_rate > 0 and tax_amount = round(tax_base::numeric * tax_rate / 100)
      else tax_rate = 0 and tax_amount = 0
    end
  ),
  constraint invoices_shipping_shape check (
    shipping_amount between 0 and 999999999999 and (shipping_enabled or shipping_amount = 0)
  ),
  constraint invoices_totals_consistent check (
    subtotal between 0 and 999999999999
    and tax_base = subtotal - discount_amount
    and grand_total = tax_base + tax_amount + shipping_amount
  ),
  constraint invoices_note_length check (note is null or char_length(note) between 1 and 1000),
  constraint invoices_status_check check (status in ('active', 'void')),
  constraint invoices_void_consistency check (
    (status = 'void') = (voided_at is not null)
    and (voided_at is null) = (void_reason is null)
    and (voided_at is null) = (voided_by is null)
  ),
  constraint invoices_void_reason_length check (void_reason is null or char_length(void_reason) between 1 and 500)
);

create index invoices_date_number_idx on public.invoices (invoice_date desc, number desc);
create index invoices_customer_idx on public.invoices (customer_id, invoice_date desc, number desc);
create index invoices_signed_by_idx on public.invoices (signed_by);
create index invoices_created_by_idx on public.invoices (created_by);

create table public.invoice_items (
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  position integer not null,
  description text not null,
  unit text,
  quantity numeric(12, 2) not null,
  unit_price bigint not null,
  line_total bigint not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  primary key (invoice_id, position),
  constraint invoice_items_position_range check (position between 1 and 200),
  constraint invoice_items_description_length check (char_length(description) between 1 and 200 and description = btrim(description)),
  constraint invoice_items_unit_length check (unit is null or (char_length(unit) between 1 and 20 and unit = btrim(unit))),
  constraint invoice_items_quantity_positive check (quantity > 0),
  constraint invoice_items_unit_price_range check (unit_price between 0 and 999999999999),
  constraint invoice_items_line_total check (
    line_total between 0 and 999999999999 and line_total = round(quantity * unit_price)
  )
);

create index invoice_items_created_by_idx on public.invoice_items (created_by);

create function private.guard_signer()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if tg_op = 'UPDATE' and v_user is not distinct from (to_jsonb(old) ->> tg_argv[0])::uuid then
    return new;
  end if;
  if not exists (
    select 1 from public.profiles p where p.user_id = v_user and p.is_active and p.role = 'manager'
  ) then
    raise exception 'invalid_signer';
  end if;
  return new;
end;
$$;

create trigger manager_signatures_guard_signer
  before insert or update of user_id on public.manager_signatures
  for each row execute function private.guard_signer('user_id');
create trigger invoices_guard_signer
  before insert or update of signed_by on public.invoices
  for each row execute function private.guard_signer('signed_by');

create trigger customers_set_audit_fields
  before insert or update on public.customers
  for each row execute function private.set_audit_fields();
create trigger company_profile_set_audit_fields
  before insert or update on public.company_profile
  for each row execute function private.set_audit_fields();
create trigger manager_signatures_set_audit_fields
  before insert or update on public.manager_signatures
  for each row execute function private.set_audit_fields();
create trigger invoice_counters_set_audit_fields
  before insert or update on public.invoice_counters
  for each row execute function private.set_audit_fields();
create trigger invoices_set_audit_fields
  before insert or update on public.invoices
  for each row execute function private.set_audit_fields();
create trigger invoice_items_set_audit_fields
  before insert or update on public.invoice_items
  for each row execute function private.set_audit_fields();

create trigger customers_audit_log
  after insert or update or delete on public.customers
  for each row execute function private.audit_row('id');
create trigger company_profile_audit_log
  after insert or update or delete on public.company_profile
  for each row execute function private.audit_row('id');
create trigger manager_signatures_audit_log
  after insert or update or delete on public.manager_signatures
  for each row execute function private.audit_row('user_id');
create trigger invoice_counters_audit_log
  after insert or update or delete on public.invoice_counters
  for each row execute function private.audit_row('period');
create trigger invoices_audit_log
  after insert or update or delete on public.invoices
  for each row execute function private.audit_row('id');
create trigger invoice_items_audit_log
  after insert or update or delete on public.invoice_items
  for each row execute function private.audit_row('invoice_id', 'position');

alter table public.customers enable row level security;
alter table public.company_profile enable row level security;
alter table public.manager_signatures enable row level security;
alter table public.invoice_counters enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;

-- Invoice tables carry no grants for API roles: every read and write goes through the manager-only RPCs.
-- These policies state the same rule in case a grant is ever added.
create policy customers_select on public.customers
  for select to authenticated using ((select private.is_manager()));
create policy company_profile_select on public.company_profile
  for select to authenticated using ((select private.is_manager()));
create policy manager_signatures_select on public.manager_signatures
  for select to authenticated using ((select private.is_manager()));
create policy invoice_counters_select on public.invoice_counters
  for select to authenticated using ((select private.is_manager()));
create policy invoices_select on public.invoices
  for select to authenticated using ((select private.is_manager()));
create policy invoice_items_select on public.invoice_items
  for select to authenticated using ((select private.is_manager()));
