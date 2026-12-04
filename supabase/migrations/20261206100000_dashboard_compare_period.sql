drop function public.get_dashboard(date, date);
drop function public.get_dashboard_focus(date, date, text, uuid, uuid, uuid);
drop function private.period_sales_performance(date, date, date);
drop function private.period_breakdown(date, date, date);

create function private.period_sales_performance(p_from date, p_to date, p_prev_from date, p_prev_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sales as (
    select i.subcategory_id, i.entry_date, i.amount
      from public.inflows i
      join public.categories c on c.id = i.category_id and c.code = 'SALES_TO'
     where i.voided_at is null
       and (i.entry_date between p_from and p_to or i.entry_date between p_prev_from and p_prev_to)
  ),
  agg as (
    select s.subcategory_id,
           coalesce(sum(s.amount) filter (where s.entry_date between p_from and p_to), 0)::bigint as amount,
           (count(*) filter (where s.entry_date between p_from and p_to))::integer as entries,
           coalesce(sum(s.amount) filter (where s.entry_date between p_prev_from and p_prev_to), 0)::bigint as previous_amount
      from sales s
     group by s.subcategory_id
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'subcategory_id', a.subcategory_id,
               'sales_name', sc.name,
               'employee_id', e.id,
               'employee_name', e.name,
               'amount', a.amount,
               'count', a.entries,
               'previous_amount', a.previous_amount,
               'rate', case when e.id is not null then private.incentive_rate_at(e.id, p_to) end,
               'incentive', case when has.rated then coalesce(inc.total, 0) end,
               'rate_changed', coalesce(chg.changed, false)
             )
             order by a.amount desc, sc.name, a.subcategory_id
           ),
           '[]'::jsonb
         )
    from agg a
    join public.subcategories sc on sc.id = a.subcategory_id
    left join public.employees e on e.sales_subcategory_id = a.subcategory_id
    left join lateral (
      select exists (select 1 from public.employee_incentive_rates r where r.employee_id = e.id) as rated
    ) has on true
    left join lateral (
      select round(sum(d.amount * private.incentive_rate_at(e.id, d.entry_date)) / 100)::bigint as total
        from (
          select s.entry_date, sum(s.amount) as amount
            from sales s
           where s.subcategory_id = a.subcategory_id and s.entry_date between p_from and p_to
           group by s.entry_date
        ) d
    ) inc on has.rated
    left join lateral (
      select exists (
               select 1
                 from public.employee_incentive_rates r
                where r.employee_id = e.id and r.effective_from > p_from and r.effective_from <= p_to
                  and r.rate is distinct from private.incentive_rate_at(e.id, r.effective_from - 1)
             ) as changed
    ) chg on e.id is not null
$$;

create function private.period_breakdown(p_from date, p_to date, p_prev_from date, p_prev_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with parts as materialized (
    select 'inflow'::text as kind, i.id as entry_id, i.entry_date, i.category_id, i.subcategory_id, null::uuid as item_id, i.amount, false as is_line
      from public.inflows i
     where i.voided_at is null
       and (i.entry_date between p_from and p_to or i.entry_date between p_prev_from and p_prev_to)
    union all
    select 'outflow', pt.outflow_id, pt.entry_date, pt.category_id, pt.subcategory_id, pt.item_id, pt.amount, pt.is_line
      from private.outflow_parts pt
     where pt.voided_at is null
       and (pt.entry_date between p_from and p_to or pt.entry_date between p_prev_from and p_prev_to)
  ),
  -- Rows that are their own entry count with count(*); only the lines of one entry can share a node.
  partial as (
    select s.kind, s.category_id, s.subcategory_id, s.item_id, grouping(s.subcategory_id, s.item_id) as g,
           coalesce(sum(s.amount) filter (where s.entry_date between p_from and p_to), 0) as amount,
           count(*) filter (where s.entry_date between p_from and p_to) as entries,
           coalesce(sum(s.amount) filter (where s.entry_date between p_prev_from and p_prev_to), 0) as previous_amount,
           count(*) filter (where s.entry_date between p_prev_from and p_prev_to) as previous_entries
      from parts s
     where not s.is_line
     group by grouping sets (
       (s.kind, s.category_id),
       (s.kind, s.category_id, s.subcategory_id),
       (s.kind, s.category_id, s.subcategory_id, s.item_id)
     )
    union all
    select s.kind, s.category_id, s.subcategory_id, s.item_id, grouping(s.subcategory_id, s.item_id),
           coalesce(sum(s.amount) filter (where s.entry_date between p_from and p_to), 0),
           count(distinct s.entry_id) filter (where s.entry_date between p_from and p_to),
           coalesce(sum(s.amount) filter (where s.entry_date between p_prev_from and p_prev_to), 0),
           count(distinct s.entry_id) filter (where s.entry_date between p_prev_from and p_prev_to)
      from parts s
     where s.is_line
     group by grouping sets (
       (s.kind, s.category_id),
       (s.kind, s.category_id, s.subcategory_id),
       (s.kind, s.category_id, s.subcategory_id, s.item_id)
     )
  ),
  nodes as (
    select x.kind, x.category_id, x.subcategory_id, x.item_id,
           case x.g when 3 then 1 when 1 then 2 else 3 end as level_rank,
           sum(x.amount)::bigint as amount,
           sum(x.entries)::integer as entries,
           sum(x.previous_amount)::bigint as previous_amount,
           sum(x.previous_entries)::integer as previous_entries
      from partial x
     where not (x.g = 0 and x.item_id is null)
     group by x.kind, x.category_id, x.subcategory_id, x.item_id, x.g
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'level', case n.level_rank when 1 then 'category' when 2 then 'subcategory' else 'item' end,
               'kind', n.kind,
               'category_id', n.category_id,
               'category_name', c.name,
               'category_code', c.code,
               'subcategory_id', n.subcategory_id,
               'subcategory_name', s.name,
               'item_id', n.item_id,
               'item_name', it.name,
               'item_is_system', coalesce(it.is_system, false),
               'amount', n.amount,
               'count', n.entries,
               'previous_amount', n.previous_amount,
               'previous_count', n.previous_entries
             )
             order by n.kind, n.level_rank, n.amount desc, c.name, s.name, it.name, n.category_id, n.subcategory_id, n.item_id
           ),
           '[]'::jsonb
         )
    from nodes n
    join public.categories c on c.id = n.category_id
    left join public.subcategories s on s.id = n.subcategory_id
    left join public.items it on it.id = n.item_id
   where n.amount > 0
$$;

create function public.get_dashboard(p_from date, p_to date, p_prev_from date default null, p_prev_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prev_from date;
  v_prev_to date;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  if (p_prev_from is null) <> (p_prev_to is null) then
    raise exception 'invalid_range';
  end if;
  if p_prev_from is null then
    v_prev_to := p_from - 1;
    v_prev_from := p_from - (p_to - p_from + 1);
  else
    perform private.assert_range(p_prev_from, p_prev_to);
    v_prev_from := p_prev_from;
    v_prev_to := p_prev_to;
  end if;

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'previous_period', jsonb_build_object('from', v_prev_from, 'to', v_prev_to),
    'kpis', jsonb_build_object(
      'current', private.period_kpis(p_from, p_to),
      'previous', private.period_kpis(v_prev_from, v_prev_to)
    ),
    'series', private.period_series(p_from, p_to),
    'breakdowns', private.period_breakdowns(p_from, p_to),
    'balances', private.balances_as_of(p_to),
    'by_employee', private.period_by_employee(p_from, p_to),
    'purchase_by_item', private.period_purchase_by_item(p_from, p_to),
    'sales_performance', private.period_sales_performance(p_from, p_to, v_prev_from, v_prev_to),
    'breakdown', private.period_breakdown(p_from, p_to, v_prev_from, v_prev_to)
  );
end;
$$;

create function public.get_dashboard_focus(
  p_from date,
  p_to date,
  p_kind text,
  p_category_id uuid,
  p_subcategory_id uuid default null,
  p_item_id uuid default null,
  p_prev_from date default null,
  p_prev_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prev_from date;
  v_prev_to date;
  v_category_code text;
  v_result jsonb;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  if (p_prev_from is null) <> (p_prev_to is null) then
    raise exception 'invalid_range';
  end if;
  if p_prev_from is null then
    v_prev_to := p_from - 1;
    v_prev_from := p_from - (p_to - p_from + 1);
  else
    perform private.assert_range(p_prev_from, p_prev_to);
    v_prev_from := p_prev_from;
    v_prev_to := p_prev_to;
  end if;

  select c.code into v_category_code from public.categories c where c.id = p_category_id and c.kind = p_kind;
  if p_kind is null or p_kind not in ('inflow', 'outflow') or not found then
    raise exception 'invalid_request';
  end if;
  if p_subcategory_id is not null
     and not exists (select 1 from public.subcategories s where s.id = p_subcategory_id and s.category_id = p_category_id) then
    raise exception 'invalid_request';
  end if;
  if p_item_id is not null
     and (p_subcategory_id is null
          or v_category_code is distinct from 'PURCHASE'
          or not exists (select 1 from public.items i where i.id = p_item_id and i.subcategory_id = p_subcategory_id)) then
    raise exception 'invalid_request';
  end if;

  with sel as (
    select x.entry_id, x.entry_date, x.account_id, sum(x.amount)::bigint as amount
      from (
        select i.id as entry_id, i.entry_date, i.account_id, i.amount
          from reporting.inflows i
         where p_kind = 'inflow'
           and (i.entry_date between p_from and p_to or i.entry_date between v_prev_from and v_prev_to)
           and i.category_id = p_category_id and (p_subcategory_id is null or i.subcategory_id = p_subcategory_id)
        union all
        select o.id, o.entry_date, o.account_id, o.amount
          from reporting.outflows o
         where p_kind = 'outflow' and p_subcategory_id is null
           and (o.entry_date between p_from and p_to or o.entry_date between v_prev_from and v_prev_to)
           and o.category_id = p_category_id
        union all
        select pt.outflow_id, pt.entry_date, pt.account_id, pt.amount
          from private.outflow_parts pt
         where p_kind = 'outflow' and p_subcategory_id is not null and pt.voided_at is null
           and (pt.entry_date between p_from and p_to or pt.entry_date between v_prev_from and v_prev_to)
           and pt.category_id = p_category_id and pt.subcategory_id = p_subcategory_id
           and (p_item_id is null or pt.item_id = p_item_id)
      ) x
     group by x.entry_id, x.entry_date, x.account_id
  )
  select jsonb_build_object(
           'daily', (
             select coalesce(jsonb_agg(
                      jsonb_build_object('date', d.entry_date, 'amount', d.amount, 'count', d.entries)
                      order by d.entry_date), '[]'::jsonb)
               from (
                 select s.entry_date, sum(s.amount)::bigint as amount, count(*)::integer as entries
                   from sel s where s.entry_date between p_from and p_to
                  group by s.entry_date
               ) d
           ),
           'previous_total', coalesce((select sum(s.amount) from sel s where s.entry_date between v_prev_from and v_prev_to), 0)::bigint,
           'previous_count', (select count(*) from sel s where s.entry_date between v_prev_from and v_prev_to)::integer,
           'by_account', (
             select coalesce(jsonb_agg(
                      jsonb_build_object('account_id', b.account_id, 'name', a.name, 'amount', b.amount, 'count', b.entries)
                      order by b.amount desc, a.name, b.account_id), '[]'::jsonb)
               from (
                 select s.account_id, sum(s.amount)::bigint as amount, count(*)::integer as entries
                   from sel s where s.entry_date between p_from and p_to
                  group by s.account_id
               ) b
               join public.accounts a on a.id = b.account_id
           ),
           'largest', (
             select jsonb_build_object('entry_date', s.entry_date, 'amount', s.amount, 'account_name', a.name)
               from sel s
               join public.accounts a on a.id = s.account_id
              where s.entry_date between p_from and p_to
              order by s.amount desc, s.entry_date, s.entry_id
              limit 1
           )
         )
    into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_dashboard(date, date, date, date) from public, anon;
revoke all on function public.get_dashboard_focus(date, date, text, uuid, uuid, uuid, date, date) from public, anon;
grant execute on function public.get_dashboard(date, date, date, date) to authenticated;
grant execute on function public.get_dashboard_focus(date, date, text, uuid, uuid, uuid, date, date) to authenticated;
