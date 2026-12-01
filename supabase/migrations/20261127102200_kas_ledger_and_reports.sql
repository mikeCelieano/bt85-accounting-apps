drop function public.get_cash_book(uuid, date, date);

-- Staff may read the ledger of their own kas from the staff window start; managers read any kas.
create function public.get_cash_book(
  p_account_id uuid,
  p_from date,
  p_to date,
  p_include_voided boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_manager boolean := private.is_manager();
  v_include_voided boolean := coalesce(p_include_voided, false);
  v_account public.accounts;
  v_opening bigint;
  v_total_in bigint;
  v_total_out bigint;
  v_rows jsonb;
begin
  perform private.assert_range(p_from, p_to);

  if not v_manager then
    if not private.can_use_account(p_account_id) then
      raise exception 'account_not_allowed';
    end if;
    if p_from < private.staff_window_start() then
      raise exception 'outside_window';
    end if;
  end if;

  select * into v_account from public.accounts a where a.id = p_account_id;
  if not found then
    raise exception 'inactive_reference';
  end if;

  select v_account.opening_balance + coalesce(sum(l.signed_amount), 0)
    into v_opening
    from reporting.ledger l
   where l.account_id = p_account_id and l.entry_date < p_from;

  select coalesce(sum(l.amount) filter (where l.signed_amount > 0), 0),
         coalesce(sum(l.amount) filter (where l.signed_amount < 0), 0)
    into v_total_in, v_total_out
    from reporting.ledger l
   where l.account_id = p_account_id and l.entry_date between p_from and p_to;

  with m as (
    select 'inflow'::text as kind, 'inflow'::text as movement, i.id, i.entry_date, i.sort_at, i.created_at,
           i.category_id, i.subcategory_id, null::uuid as counter_account_id, i.note,
           false as is_in_out, i.is_in_out_total, i.amount, i.amount as signed_amount,
           i.created_by, i.version, i.voided_at, i.void_reason
      from public.inflows i
     where i.account_id = p_account_id and i.entry_date between p_from and p_to
       and (v_include_voided or i.voided_at is null)
    union all
    select 'outflow', 'outflow', o.id, o.entry_date, o.sort_at, o.created_at,
           o.category_id, o.subcategory_id, null::uuid, o.note,
           o.is_in_out, false, o.amount, -o.amount,
           o.created_by, o.version, o.voided_at, o.void_reason
      from public.outflows o
     where o.account_id = p_account_id and o.entry_date between p_from and p_to
       and (v_include_voided or o.voided_at is null)
    union all
    select 'transfer', 'transfer_out', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.destination_account_id, t.note,
           false, false, t.amount, -t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason
      from public.transfers t
     where t.source_account_id = p_account_id and t.entry_date between p_from and p_to
       and (v_include_voided or t.voided_at is null)
    union all
    select 'transfer', 'transfer_in', t.id, t.entry_date, t.sort_at, t.created_at,
           null::uuid, null::uuid, t.source_account_id, t.note,
           false, false, t.amount, t.amount,
           t.created_by, t.version, t.voided_at, t.void_reason
      from public.transfers t
     where t.destination_account_id = p_account_id and t.entry_date between p_from and p_to
       and (v_include_voided or t.voided_at is null)
  ),
  r as (
    select m.*,
           case when m.voided_at is null then
             v_opening + sum(case when m.voided_at is null then m.signed_amount else 0 end) over (
               order by m.entry_date, m.sort_at, m.id, m.movement
               rows between unbounded preceding and current row
             )
           end as balance
      from m
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'kind', r.kind,
               'movement', r.movement,
               'id', r.id,
               'entry_date', r.entry_date,
               'sort_at', r.sort_at,
               'created_at', r.created_at,
               'category_id', r.category_id,
               'category_name', c.name,
               'category_code', c.code,
               'report_group', c.report_group,
               'subcategory_id', r.subcategory_id,
               'subcategory_name', s.name,
               'subcategory_code', s.code,
               'sales_by', case when c.code = 'SALES_TO' then s.name end,
               'counter_account_id', r.counter_account_id,
               'counter_account_name', ca.name,
               'note', r.note,
               'is_in_out', r.is_in_out,
               'is_in_out_total', r.is_in_out_total,
               'inflow', case when r.signed_amount > 0 then r.amount end,
               'outflow', case when r.signed_amount < 0 then r.amount end,
               'balance', r.balance,
               'created_by', r.created_by,
               'created_by_name', p.name,
               'version', r.version,
               'has_pending_request', exists (
                 select 1 from public.change_requests q
                  where q.entry_kind = r.kind and q.entry_id = r.id and q.status = 'pending'
                    and (v_manager or q.requested_by = v_uid)
               ),
               'voided_at', r.voided_at,
               'void_reason', r.void_reason
             )
             order by r.entry_date, r.sort_at, r.id, r.movement
           ),
           '[]'::jsonb
         )
    into v_rows
    from r
    left join public.categories c on c.id = r.category_id
    left join public.subcategories s on s.id = r.subcategory_id
    left join public.accounts ca on ca.id = r.counter_account_id
    left join public.profiles p on p.user_id = r.created_by;

  return jsonb_build_object(
    'account', jsonb_build_object('id', v_account.id, 'name', v_account.name),
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'opening', v_opening,
    'total_in', v_total_in,
    'total_out', v_total_out,
    'closing', v_opening + v_total_in - v_total_out,
    'rows', v_rows
  );
end;
$$;

create function public.get_today_summary(p_account_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_local();
  v_account public.accounts;
  v_setoran bigint;
  v_in_out bigint;
  v_pengeluaran bigint;
  v_transfer_in bigint;
  v_transfer_out bigint;
  v_balance bigint;
  v_sources jsonb;
begin
  perform private.require_user();
  if not private.can_use_account(p_account_id) then
    raise exception 'account_not_allowed';
  end if;

  select * into v_account from public.accounts a where a.id = p_account_id;
  if not found then
    raise exception 'inactive_reference';
  end if;

  select coalesce(sum(i.amount) filter (where i.report_group = 'revenue' and not i.is_in_out_total), 0),
         coalesce(sum(i.amount) filter (where i.is_in_out_total), 0)
    into v_setoran, v_in_out
    from reporting.inflows i
   where i.account_id = p_account_id and i.entry_date = v_today;

  select coalesce(sum(o.amount), 0)
    into v_pengeluaran
    from reporting.outflows o
   where o.account_id = p_account_id and o.entry_date = v_today;

  select coalesce(sum(t.amount) filter (where t.destination_account_id = p_account_id), 0),
         coalesce(sum(t.amount) filter (where t.source_account_id = p_account_id), 0)
    into v_transfer_in, v_transfer_out
    from reporting.transfers t
   where t.entry_date = v_today
     and p_account_id in (t.source_account_id, t.destination_account_id);

  select v_account.opening_balance + coalesce(sum(l.signed_amount), 0)
    into v_balance
    from reporting.ledger l
   where l.account_id = p_account_id and l.entry_date <= v_today;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'label', x.label,
               'category_code', x.category_code,
               'category_name', x.category_name,
               'subcategory_id', x.subcategory_id,
               'amount', x.amount
             )
             order by x.category_sort, x.subcategory_sort, x.label
           ),
           '[]'::jsonb
         )
    into v_sources
    from (
      select i.subcategory_id,
             i.subcategory_name as label,
             i.category_code,
             i.category_name,
             c.sort_order as category_sort,
             s.sort_order as subcategory_sort,
             sum(i.amount)::bigint as amount
        from reporting.inflows i
        join public.categories c on c.id = i.category_id
        join public.subcategories s on s.id = i.subcategory_id
       where i.account_id = p_account_id
         and i.entry_date = v_today
         and i.report_group = 'revenue'
         and not i.is_in_out_total
       group by i.subcategory_id, i.subcategory_name, i.category_code, i.category_name, c.sort_order, s.sort_order
    ) x;

  return jsonb_build_object(
    'date', v_today,
    'account_id', p_account_id,
    'setoran', v_setoran,
    'in_out', v_in_out,
    'pendapatan', v_setoran + v_in_out,
    'pengeluaran', v_pengeluaran,
    'transfer_masuk', v_transfer_in,
    'transfer_keluar', v_transfer_out,
    'saldo_akhir', v_balance,
    'by_source', v_sources
  );
end;
$$;

-- Periods are calendar days, months or years; the first and last one are limited to p_from..p_to.
-- Without a kas, transfers appear on both sides in equal amounts and cancel out in the closing balance.
create function public.get_kas_report(
  p_granularity text,
  p_from date,
  p_to date,
  p_account_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_step interval;
  v_base bigint;
  v_rows jsonb;
  v_totals jsonb;
  v_account jsonb;
  v_too_long boolean;
begin
  perform private.require_manager();

  if p_granularity is null or p_granularity not in ('day', 'month', 'year')
     or p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid_text';
  end if;
  v_too_long := case p_granularity
    when 'day' then p_to - p_from + 1 > 400
    when 'month' then (extract(year from p_to) - extract(year from p_from)) * 12
                      + extract(month from p_to) - extract(month from p_from) + 1 > 120
    else extract(year from p_to) - extract(year from p_from) + 1 > 20
  end;
  if v_too_long then
    raise exception 'invalid_range';
  end if;
  v_step := case p_granularity when 'day' then interval '1 day' when 'month' then interval '1 month' else interval '1 year' end;

  if p_account_id is not null then
    select jsonb_build_object('id', a.id, 'name', a.name) into v_account
      from public.accounts a where a.id = p_account_id;
    if v_account is null then
      raise exception 'inactive_reference';
    end if;
  end if;

  select coalesce(sum(a.opening_balance), 0)
         + coalesce((
             select sum(l.signed_amount)
               from reporting.ledger l
              where (p_account_id is null or l.account_id = p_account_id) and l.entry_date < p_from
           ), 0)
    into v_base
    from public.accounts a
   where p_account_id is null or a.id = p_account_id;

  with periods as (
    select g.d::date as period_start
      from generate_series(date_trunc(p_granularity, p_from::timestamp), p_to::timestamp, v_step) as g (d)
  ),
  mv as (
    select i.entry_date, 'in'::text as kind, i.report_group, i.is_in_out_total as is_total, i.amount
      from reporting.inflows i
     where i.entry_date between p_from and p_to and (p_account_id is null or i.account_id = p_account_id)
    union all
    select o.entry_date, 'out', o.report_group, false, o.amount
      from reporting.outflows o
     where o.entry_date between p_from and p_to and (p_account_id is null or o.account_id = p_account_id)
    union all
    select t.entry_date, 'transfer_in', null, false, t.amount
      from reporting.transfers t
     where t.entry_date between p_from and p_to and (p_account_id is null or t.destination_account_id = p_account_id)
    union all
    select t.entry_date, 'transfer_out', null, false, t.amount
      from reporting.transfers t
     where t.entry_date between p_from and p_to and (p_account_id is null or t.source_account_id = p_account_id)
  ),
  agg as (
    select date_trunc(p_granularity, mv.entry_date::timestamp)::date as period_start,
           coalesce(sum(mv.amount) filter (where mv.kind = 'in' and mv.report_group = 'revenue' and not mv.is_total), 0)::bigint as setoran,
           coalesce(sum(mv.amount) filter (where mv.kind = 'in' and mv.is_total), 0)::bigint as in_out,
           coalesce(sum(mv.amount) filter (where mv.kind = 'in' and mv.report_group = 'other_income'), 0)::bigint as pendapatan_lain,
           coalesce(sum(mv.amount) filter (where mv.kind = 'out'), 0)::bigint as pengeluaran,
           coalesce(sum(mv.amount) filter (where mv.kind = 'out' and mv.report_group = 'cogs'), 0)::bigint as hpp,
           coalesce(sum(mv.amount) filter (where mv.kind = 'out' and mv.report_group = 'opex'), 0)::bigint as biaya_operasional,
           coalesce(sum(mv.amount) filter (where mv.kind = 'out' and mv.report_group = 'other_expense'), 0)::bigint as beban_lain,
           coalesce(sum(mv.amount) filter (where mv.kind = 'in'), 0)::bigint as total_in,
           coalesce(sum(mv.amount) filter (where mv.kind = 'transfer_in'), 0)::bigint as transfer_masuk,
           coalesce(sum(mv.amount) filter (where mv.kind = 'transfer_out'), 0)::bigint as transfer_keluar
      from mv
     group by 1
  ),
  per_period as (
    select p.period_start,
           coalesce(a.setoran, 0) as setoran,
           coalesce(a.in_out, 0) as in_out,
           coalesce(a.pendapatan_lain, 0) as pendapatan_lain,
           coalesce(a.pengeluaran, 0) as pengeluaran,
           coalesce(a.hpp, 0) as hpp,
           coalesce(a.biaya_operasional, 0) as biaya_operasional,
           coalesce(a.beban_lain, 0) as beban_lain,
           coalesce(a.total_in, 0) as total_in,
           coalesce(a.transfer_masuk, 0) as transfer_masuk,
           coalesce(a.transfer_keluar, 0) as transfer_keluar
      from periods p
      left join agg a on a.period_start = p.period_start
  ),
  calc as (
    select q.*,
           q.setoran + q.in_out as pendapatan,
           q.setoran + q.in_out - q.hpp as laba_kotor,
           q.setoran + q.in_out - q.hpp - q.biaya_operasional + q.pendapatan_lain - q.beban_lain as laba_bersih,
           q.total_in - q.pengeluaran + q.transfer_masuk - q.transfer_keluar as net
      from per_period q
  ),
  fin as (
    select c.*,
           v_base + coalesce(sum(c.net) over (
             order by c.period_start rows between unbounded preceding and 1 preceding
           ), 0) as opening
      from calc c
  ),
  closed as (
    select f.*, f.opening + f.net as closing
      from fin f
  )
  select
    (select coalesce(
              jsonb_agg(
                jsonb_build_object(
                  'period_start', x.period_start,
                  'period_end', (x.period_start + v_step - interval '1 day')::date,
                  'opening', x.opening,
                  'setoran', x.setoran,
                  'in_out', x.in_out,
                  'pendapatan', x.pendapatan,
                  'pendapatan_lain', x.pendapatan_lain,
                  'pengeluaran', x.pengeluaran,
                  'hpp', x.hpp,
                  'biaya_operasional', x.biaya_operasional,
                  'beban_lain', x.beban_lain,
                  'laba_kotor', x.laba_kotor,
                  'laba_bersih', x.laba_bersih,
                  'margin_laba_kotor', case when x.pendapatan = 0 then null else round(x.laba_kotor::numeric / x.pendapatan, 4) end,
                  'transfer_masuk', x.transfer_masuk,
                  'transfer_keluar', x.transfer_keluar,
                  'closing', x.closing
                )
                order by x.period_start
              ),
              '[]'::jsonb
            )
       from closed x),
    (select jsonb_build_object(
              'opening', (array_agg(x.opening order by x.period_start))[1],
              'setoran', sum(x.setoran)::bigint,
              'in_out', sum(x.in_out)::bigint,
              'pendapatan', sum(x.pendapatan)::bigint,
              'pendapatan_lain', sum(x.pendapatan_lain)::bigint,
              'pengeluaran', sum(x.pengeluaran)::bigint,
              'hpp', sum(x.hpp)::bigint,
              'biaya_operasional', sum(x.biaya_operasional)::bigint,
              'beban_lain', sum(x.beban_lain)::bigint,
              'laba_kotor', sum(x.laba_kotor)::bigint,
              'laba_bersih', sum(x.laba_bersih)::bigint,
              'margin_laba_kotor', case when sum(x.pendapatan) = 0 then null
                                        else round(sum(x.laba_kotor)::numeric / sum(x.pendapatan), 4) end,
              'transfer_masuk', sum(x.transfer_masuk)::bigint,
              'transfer_keluar', sum(x.transfer_keluar)::bigint,
              'closing', (array_agg(x.closing order by x.period_start desc))[1]
            )
       from closed x)
    into v_rows, v_totals;

  return jsonb_build_object(
    'granularity', p_granularity,
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'account', v_account,
    'rows', v_rows,
    'totals', v_totals
  );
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
       and p.proname in ('get_cash_book', 'get_today_summary', 'get_kas_report')
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end;
$$;
