alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.account_access enable row level security;
alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.inflows enable row level security;
alter table public.outflows enable row level security;
alter table public.transfers enable row level security;
alter table public.change_requests enable row level security;
alter table private.audit_log enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using ((select private.is_active_user()));

create policy accounts_select on public.accounts
  for select to authenticated
  using ((select private.is_active_user()));

create policy account_access_select on public.account_access
  for select to authenticated
  using (
    (select private.is_active_user())
    and (user_id = (select auth.uid()) or (select private.is_manager()))
  );

create policy categories_select on public.categories
  for select to authenticated
  using ((select private.is_active_user()) and (is_active or (select private.is_manager())));

create policy subcategories_select on public.subcategories
  for select to authenticated
  using ((select private.is_active_user()) and (is_active or (select private.is_manager())));

create policy inflows_select on public.inflows
  for select to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_manager())
      or (entry_date >= (select private.staff_window_start()) and private.can_use_account(account_id))
    )
  );

create policy outflows_select on public.outflows
  for select to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_manager())
      or (entry_date >= (select private.staff_window_start()) and private.can_use_account(account_id))
    )
  );

create policy transfers_select on public.transfers
  for select to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_manager())
      or (
        entry_date >= (select private.staff_window_start())
        and (private.can_use_account(source_account_id) or private.can_use_account(destination_account_id))
      )
    )
  );

create policy change_requests_select on public.change_requests
  for select to authenticated
  using (
    (select private.is_active_user())
    and ((select private.is_manager()) or requested_by = (select auth.uid()))
  );

grant select (user_id, username, name, role, is_active) on public.profiles to authenticated;
grant select (id, name, is_default, is_active, sort_order) on public.accounts to authenticated;
grant select on
  public.account_access,
  public.categories,
  public.subcategories,
  public.inflows,
  public.outflows,
  public.transfers,
  public.change_requests
  to authenticated;

grant execute on function
  private.is_active_user(),
  private.is_manager(),
  private.can_use_account(uuid),
  private.staff_window_start(),
  private.today_local(),
  private.app_timezone()
  to authenticated;

create view public.entry_list with (security_invoker = true) as
select
  'inflow'::text as kind,
  i.id,
  i.entry_date,
  i.sort_at,
  i.account_id,
  a.name as account_name,
  null::uuid as counter_account_id,
  null::text as counter_account_name,
  i.category_id,
  c.name as category_name,
  c.code as category_code,
  i.subcategory_id,
  s.name as subcategory_name,
  s.code as subcategory_code,
  case when c.code = 'SALES_TO' then s.name end as sales_by,
  i.amount,
  i.note,
  false as is_in_out,
  i.is_in_out_total,
  i.created_at,
  i.created_by,
  cp.name as created_by_name,
  i.updated_at,
  i.updated_by,
  up.name as updated_by_name,
  i.version,
  i.voided_at,
  i.void_reason,
  exists (
    select 1 from public.change_requests r
    where r.entry_kind = 'inflow' and r.entry_id = i.id and r.status = 'pending'
  ) as has_pending_request
from public.inflows i
join public.accounts a on a.id = i.account_id
left join public.categories c on c.id = i.category_id
left join public.subcategories s on s.id = i.subcategory_id
left join public.profiles cp on cp.user_id = i.created_by
left join public.profiles up on up.user_id = i.updated_by
union all
select
  'outflow'::text,
  o.id,
  o.entry_date,
  o.sort_at,
  o.account_id,
  a.name,
  null::uuid,
  null::text,
  o.category_id,
  c.name,
  c.code,
  o.subcategory_id,
  s.name,
  s.code,
  null::text,
  o.amount,
  o.note,
  o.is_in_out,
  false,
  o.created_at,
  o.created_by,
  cp.name,
  o.updated_at,
  o.updated_by,
  up.name,
  o.version,
  o.voided_at,
  o.void_reason,
  exists (
    select 1 from public.change_requests r
    where r.entry_kind = 'outflow' and r.entry_id = o.id and r.status = 'pending'
  )
from public.outflows o
join public.accounts a on a.id = o.account_id
left join public.categories c on c.id = o.category_id
left join public.subcategories s on s.id = o.subcategory_id
left join public.profiles cp on cp.user_id = o.created_by
left join public.profiles up on up.user_id = o.updated_by
union all
select
  'transfer'::text,
  t.id,
  t.entry_date,
  t.sort_at,
  t.source_account_id,
  a.name,
  t.destination_account_id,
  d.name,
  null::uuid,
  null::text,
  null::text,
  null::uuid,
  null::text,
  null::text,
  null::text,
  t.amount,
  t.note,
  false,
  false,
  t.created_at,
  t.created_by,
  cp.name,
  t.updated_at,
  t.updated_by,
  up.name,
  t.version,
  t.voided_at,
  t.void_reason,
  exists (
    select 1 from public.change_requests r
    where r.entry_kind = 'transfer' and r.entry_id = t.id and r.status = 'pending'
  )
from public.transfers t
join public.accounts a on a.id = t.source_account_id
join public.accounts d on d.id = t.destination_account_id
left join public.profiles cp on cp.user_id = t.created_by
left join public.profiles up on up.user_id = t.updated_by;

create view public.change_request_list with (security_invoker = true) as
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
  e.entry_date,
  e.account_id as entry_account_id,
  e.account_name as entry_account_name,
  e.counter_account_id as entry_counter_account_id,
  e.counter_account_name as entry_counter_account_name,
  e.category_id as entry_category_id,
  e.category_name as entry_category_name,
  e.subcategory_id as entry_subcategory_id,
  e.subcategory_name as entry_subcategory_name,
  e.amount as entry_amount,
  e.note as entry_note,
  e.is_in_out as entry_is_in_out,
  e.version as entry_current_version,
  e.voided_at as entry_voided_at
from public.change_requests r
join public.profiles rp on rp.user_id = r.requested_by
left join public.profiles dp on dp.user_id = r.decided_by
left join public.entry_list e on e.kind = r.entry_kind and e.id = r.entry_id;

grant select on public.entry_list, public.change_request_list to authenticated;
