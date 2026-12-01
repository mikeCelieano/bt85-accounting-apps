create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null,
  name text not null,
  phone_number text not null,
  email extensions.citext,
  role text not null,
  note text,
  is_active boolean not null default true,
  password_changed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint profiles_username_key unique (username),
  constraint profiles_username_format check (username::text ~ '^[a-z0-9._]{3,30}$'),
  constraint profiles_name_length check (char_length(name) between 1 and 100 and name = btrim(name)),
  constraint profiles_phone_format check (phone_number ~ '^08[0-9]{8,11}$'),
  constraint profiles_email_format check (
    email is null
    or (char_length(email::text) <= 254 and email::text ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  constraint profiles_role_check check (role in ('staff', 'manager')),
  constraint profiles_note_length check (note is null or char_length(note) <= 500)
);

create index profiles_created_by_idx on public.profiles (created_by);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  opening_balance bigint not null default 0,
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint accounts_name_length check (char_length(name) between 1 and 60 and name = btrim(name)),
  constraint accounts_opening_balance_range check (opening_balance between 0 and 999999999999),
  constraint accounts_default_is_active check (not is_default or is_active)
);

create unique index accounts_name_key on public.accounts (lower(name));
create unique index accounts_single_default_key on public.accounts ((true)) where is_default;
create index accounts_created_by_idx on public.accounts (created_by);

create table public.account_access (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  primary key (user_id, account_id)
);

create index account_access_account_id_idx on public.account_access (account_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  name text not null,
  code text,
  report_group text not null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint categories_kind_check check (kind in ('inflow', 'outflow')),
  constraint categories_name_length check (char_length(name) between 1 and 60 and name = btrim(name)),
  constraint categories_report_group_check check (
    (kind = 'inflow' and report_group in ('revenue', 'other_income'))
    or (kind = 'outflow' and report_group in ('cogs', 'opex', 'other_expense'))
  ),
  constraint categories_code_check check (
    code is null
    or (kind = 'inflow' and code in ('REVENUE', 'SALES_TO') and report_group = 'revenue')
    or (kind = 'outflow' and code = 'PURCHASE' and report_group = 'cogs')
    or (kind = 'outflow' and code = 'OPERATIONAL' and report_group = 'opex')
  ),
  constraint categories_system_has_code check (is_system = (code is not null)),
  constraint categories_system_is_active check (not is_system or is_active),
  constraint categories_id_kind_key unique (id, kind)
);

create unique index categories_kind_name_key on public.categories (kind, lower(name));
create unique index categories_code_key on public.categories (code) where code is not null;
create index categories_created_by_idx on public.categories (created_by);

create table public.subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete cascade,
  name text not null,
  code text,
  is_system boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint subcategories_name_length check (char_length(name) between 1 and 60 and name = btrim(name)),
  constraint subcategories_code_check check (code is null or code in ('OTHERS', 'IN_OUT')),
  constraint subcategories_system_has_code check (is_system = (code is not null)),
  constraint subcategories_system_is_active check (not is_system or is_active),
  constraint subcategories_id_category_key unique (id, category_id)
);

create unique index subcategories_category_name_key on public.subcategories (category_id, lower(name));
create unique index subcategories_others_key on public.subcategories (category_id) where code = 'OTHERS';
create unique index subcategories_in_out_key on public.subcategories ((true)) where code = 'IN_OUT';
create index subcategories_created_by_idx on public.subcategories (created_by);

-- The constant `kind` column lets a composite foreign key keep inflows on inflow
-- categories and outflows on outflow categories.
create table public.inflows (
  id uuid primary key,
  kind text not null default 'inflow',
  entry_date date not null,
  account_id uuid not null references public.accounts (id),
  category_id uuid not null,
  subcategory_id uuid not null,
  amount bigint not null,
  note text,
  is_in_out_total boolean not null default false,
  sort_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (user_id),
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint inflows_kind_check check (kind = 'inflow'),
  constraint inflows_subcategory_fkey foreign key (subcategory_id, category_id)
    references public.subcategories (id, category_id),
  constraint inflows_category_kind_fkey foreign key (category_id, kind)
    references public.categories (id, kind),
  constraint inflows_amount_range check (amount >= 1 and (is_in_out_total or amount <= 999999999999)),
  constraint inflows_note_length check (note is null or char_length(note) <= 500),
  constraint inflows_void_reason_length check (void_reason is null or char_length(void_reason) between 1 and 500),
  constraint inflows_void_consistency check ((voided_at is null) = (void_reason is null))
);

create unique index inflows_in_out_total_key on public.inflows (account_id, entry_date) where is_in_out_total;
create index inflows_account_date_idx on public.inflows (account_id, entry_date);
create index inflows_date_idx on public.inflows (entry_date);
create index inflows_created_by_idx on public.inflows (created_by);
create index inflows_category_idx on public.inflows (category_id, kind);
create index inflows_subcategory_idx on public.inflows (subcategory_id, category_id);

create table public.outflows (
  id uuid primary key,
  kind text not null default 'outflow',
  entry_date date not null,
  account_id uuid not null references public.accounts (id),
  category_id uuid not null,
  subcategory_id uuid not null,
  amount bigint not null,
  note text,
  is_in_out boolean not null default false,
  sort_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (user_id),
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint outflows_kind_check check (kind = 'outflow'),
  constraint outflows_subcategory_fkey foreign key (subcategory_id, category_id)
    references public.subcategories (id, category_id),
  constraint outflows_category_kind_fkey foreign key (category_id, kind)
    references public.categories (id, kind),
  constraint outflows_amount_range check (amount between 1 and 999999999999),
  constraint outflows_note_length check (note is null or char_length(note) <= 500),
  constraint outflows_void_reason_length check (void_reason is null or char_length(void_reason) between 1 and 500),
  constraint outflows_void_consistency check ((voided_at is null) = (void_reason is null))
);

create index outflows_account_date_idx on public.outflows (account_id, entry_date);
create index outflows_date_idx on public.outflows (entry_date);
create index outflows_created_by_idx on public.outflows (created_by);
create index outflows_category_idx on public.outflows (category_id, kind);
create index outflows_subcategory_idx on public.outflows (subcategory_id, category_id);
create index outflows_in_out_idx on public.outflows (account_id, entry_date) where is_in_out and voided_at is null;

create table public.transfers (
  id uuid primary key,
  entry_date date not null,
  source_account_id uuid not null references public.accounts (id),
  destination_account_id uuid not null references public.accounts (id),
  amount bigint not null,
  note text,
  sort_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (user_id),
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (user_id),
  version integer not null default 1,
  constraint transfers_accounts_differ check (source_account_id <> destination_account_id),
  constraint transfers_amount_range check (amount between 1 and 999999999999),
  constraint transfers_note_length check (note is null or char_length(note) <= 500),
  constraint transfers_void_reason_length check (void_reason is null or char_length(void_reason) between 1 and 500),
  constraint transfers_void_consistency check ((voided_at is null) = (void_reason is null))
);

create index transfers_source_date_idx on public.transfers (source_account_id, entry_date);
create index transfers_destination_date_idx on public.transfers (destination_account_id, entry_date);
create index transfers_date_idx on public.transfers (entry_date);
create index transfers_created_by_idx on public.transfers (created_by);

create table public.change_requests (
  id uuid primary key,
  entry_kind text not null,
  entry_id uuid not null,
  request_type text not null,
  proposed_changes jsonb,
  reason text not null,
  status text not null default 'pending',
  entry_version integer not null,
  requested_by uuid not null references public.profiles (user_id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (user_id),
  decided_at timestamptz,
  decision_note text,
  constraint change_requests_entry_kind_check check (entry_kind in ('inflow', 'outflow', 'transfer')),
  constraint change_requests_type_check check (request_type in ('edit', 'void')),
  constraint change_requests_status_check check (status in ('pending', 'approved', 'rejected', 'cancelled', 'stale')),
  constraint change_requests_reason_length check (char_length(reason) between 1 and 500),
  constraint change_requests_note_length check (decision_note is null or char_length(decision_note) <= 500),
  constraint change_requests_changes_match_type check ((request_type = 'edit') = (proposed_changes is not null)),
  constraint change_requests_decided_match_status check ((status = 'pending') = (decided_at is null))
);

create unique index change_requests_one_pending_key on public.change_requests (entry_kind, entry_id)
  where status = 'pending';
create index change_requests_entry_idx on public.change_requests (entry_kind, entry_id);
create index change_requests_requested_by_idx on public.change_requests (requested_by, requested_at desc);
create index change_requests_status_idx on public.change_requests (status, requested_at desc);
create index change_requests_decided_by_idx on public.change_requests (decided_by);

create table private.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  constraint audit_log_action_check check (action in ('INSERT', 'UPDATE', 'DELETE'))
);

create index audit_log_row_idx on private.audit_log (table_name, row_id, changed_at desc);
create index audit_log_changed_at_idx on private.audit_log (changed_at desc);

revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
