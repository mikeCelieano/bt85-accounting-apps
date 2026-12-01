create view reporting.inflows as
select
  i.id,
  i.entry_date,
  date_trunc('week', i.entry_date::timestamp)::date as week_start,
  date_trunc('month', i.entry_date::timestamp)::date as month_start,
  i.account_id,
  a.name as account_name,
  i.category_id,
  c.name as category_name,
  c.code as category_code,
  c.report_group,
  i.subcategory_id,
  s.name as subcategory_name,
  s.code as subcategory_code,
  case when c.code = 'SALES_TO' then s.name end as sales_by,
  i.amount,
  i.note,
  i.is_in_out_total,
  i.sort_at,
  i.created_at,
  i.created_by,
  p.name as created_by_name
from public.inflows i
join public.accounts a on a.id = i.account_id
join public.categories c on c.id = i.category_id
join public.subcategories s on s.id = i.subcategory_id
left join public.profiles p on p.user_id = i.created_by
where i.voided_at is null;

create view reporting.outflows as
select
  o.id,
  o.entry_date,
  date_trunc('week', o.entry_date::timestamp)::date as week_start,
  date_trunc('month', o.entry_date::timestamp)::date as month_start,
  o.account_id,
  a.name as account_name,
  o.category_id,
  c.name as category_name,
  c.code as category_code,
  c.report_group,
  o.subcategory_id,
  s.name as subcategory_name,
  s.code as subcategory_code,
  o.amount,
  o.note,
  o.is_in_out,
  o.sort_at,
  o.created_at,
  o.created_by,
  p.name as created_by_name
from public.outflows o
join public.accounts a on a.id = o.account_id
join public.categories c on c.id = o.category_id
join public.subcategories s on s.id = o.subcategory_id
left join public.profiles p on p.user_id = o.created_by
where o.voided_at is null;

create view reporting.transfers as
select
  t.id,
  t.entry_date,
  date_trunc('week', t.entry_date::timestamp)::date as week_start,
  date_trunc('month', t.entry_date::timestamp)::date as month_start,
  t.source_account_id,
  sa.name as source_account_name,
  t.destination_account_id,
  da.name as destination_account_name,
  t.amount,
  t.note,
  t.sort_at,
  t.created_at,
  t.created_by,
  p.name as created_by_name
from public.transfers t
join public.accounts sa on sa.id = t.source_account_id
join public.accounts da on da.id = t.destination_account_id
left join public.profiles p on p.user_id = t.created_by
where t.voided_at is null;

-- One row per movement on a kas, signed from that kas' point of view.
create view reporting.ledger as
select
  'inflow'::text as movement,
  'inflow'::text as entry_kind,
  i.id as entry_id,
  i.entry_date,
  i.sort_at,
  i.account_id,
  i.account_name,
  null::uuid as counter_account_id,
  null::text as counter_account_name,
  i.category_name,
  i.subcategory_name,
  i.sales_by,
  i.note,
  i.amount,
  i.amount as signed_amount,
  false as is_in_out,
  i.is_in_out_total,
  i.created_by,
  i.created_by_name
from reporting.inflows i
union all
select
  'outflow',
  'outflow',
  o.id,
  o.entry_date,
  o.sort_at,
  o.account_id,
  o.account_name,
  null::uuid,
  null::text,
  o.category_name,
  o.subcategory_name,
  null::text,
  o.note,
  o.amount,
  -o.amount,
  o.is_in_out,
  false,
  o.created_by,
  o.created_by_name
from reporting.outflows o
union all
select
  'transfer_out',
  'transfer',
  t.id,
  t.entry_date,
  t.sort_at,
  t.source_account_id,
  t.source_account_name,
  t.destination_account_id,
  t.destination_account_name,
  null::text,
  null::text,
  null::text,
  t.note,
  t.amount,
  -t.amount,
  false,
  false,
  t.created_by,
  t.created_by_name
from reporting.transfers t
union all
select
  'transfer_in',
  'transfer',
  t.id,
  t.entry_date,
  t.sort_at,
  t.destination_account_id,
  t.destination_account_name,
  t.source_account_id,
  t.source_account_name,
  null::text,
  null::text,
  null::text,
  t.note,
  t.amount,
  t.amount,
  false,
  false,
  t.created_by,
  t.created_by_name
from reporting.transfers t;

create view reporting.account_balances as
select
  a.id as account_id,
  a.name as account_name,
  a.is_default,
  a.is_active,
  a.sort_order,
  a.opening_balance,
  coalesce(l.total_inflow, 0)::bigint as total_inflow,
  coalesce(l.total_outflow, 0)::bigint as total_outflow,
  coalesce(l.transfers_in, 0)::bigint as transfers_in,
  coalesce(l.transfers_out, 0)::bigint as transfers_out,
  (a.opening_balance + coalesce(l.net, 0))::bigint as balance
from public.accounts a
left join lateral (
  select
    sum(m.amount) filter (where m.movement = 'inflow') as total_inflow,
    sum(m.amount) filter (where m.movement = 'outflow') as total_outflow,
    sum(m.amount) filter (where m.movement = 'transfer_in') as transfers_in,
    sum(m.amount) filter (where m.movement = 'transfer_out') as transfers_out,
    sum(m.signed_amount) as net
  from reporting.ledger m
  where m.account_id = a.id
) l on true;

create view reporting.daily_summary as
with movements as (
  select entry_date, 'inflow'::text as direction, report_group, amount from reporting.inflows
  union all
  select entry_date, 'outflow', report_group, amount from reporting.outflows
),
totals as (
  select
    entry_date,
    coalesce(sum(amount) filter (where direction = 'inflow' and report_group = 'revenue'), 0)::bigint as revenue,
    coalesce(sum(amount) filter (where direction = 'inflow' and report_group = 'other_income'), 0)::bigint as other_income,
    coalesce(sum(amount) filter (where direction = 'outflow' and report_group = 'cogs'), 0)::bigint as cogs,
    coalesce(sum(amount) filter (where direction = 'outflow' and report_group = 'opex'), 0)::bigint as opex,
    coalesce(sum(amount) filter (where direction = 'outflow' and report_group = 'other_expense'), 0)::bigint as other_expense,
    coalesce(sum(amount) filter (where direction = 'inflow'), 0)::bigint as total_inflow,
    coalesce(sum(amount) filter (where direction = 'outflow'), 0)::bigint as total_outflow
  from movements
  group by entry_date
)
select
  entry_date,
  revenue,
  other_income,
  cogs,
  opex,
  other_expense,
  (revenue - cogs) as gross_profit,
  case when revenue = 0 then null else round((revenue - cogs)::numeric / revenue, 4) end as gross_margin,
  (revenue - cogs - opex + other_income - other_expense) as net_profit,
  total_inflow,
  total_outflow,
  (total_inflow - total_outflow) as net_cash_flow
from totals;

create view reporting.monthly_pnl as
with totals as (
  select
    date_trunc('month', entry_date::timestamp)::date as month_start,
    sum(revenue)::bigint as revenue,
    sum(other_income)::bigint as other_income,
    sum(cogs)::bigint as cogs,
    sum(opex)::bigint as opex,
    sum(other_expense)::bigint as other_expense,
    sum(total_inflow)::bigint as total_inflow,
    sum(total_outflow)::bigint as total_outflow
  from reporting.daily_summary
  group by 1
)
select
  month_start,
  revenue,
  other_income,
  cogs,
  opex,
  other_expense,
  (revenue - cogs) as gross_profit,
  case when revenue = 0 then null else round((revenue - cogs)::numeric / revenue, 4) end as gross_margin,
  (revenue - cogs - opex + other_income - other_expense) as net_profit,
  total_inflow,
  total_outflow,
  (total_inflow - total_outflow) as net_cash_flow
from totals;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'looker_reader') then
    create role looker_reader nologin;
  end if;
end;
$$;

alter role looker_reader set statement_timeout = '30s';
alter role looker_reader set default_transaction_read_only = on;

grant usage on schema reporting to looker_reader;
grant select on all tables in schema reporting to looker_reader;
alter default privileges for role postgres in schema reporting grant select on tables to looker_reader;

revoke all on schema reporting from anon, authenticated;
revoke all on all tables in schema reporting from anon, authenticated;
