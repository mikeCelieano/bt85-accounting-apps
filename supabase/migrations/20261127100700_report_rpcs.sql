create function private.assert_range(p_from date, p_to date)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'invalid_text';
  end if;
end;
$$;

create function private.period_kpis(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'revenue', t.revenue,
    'cogs', t.cogs,
    'gross_profit', t.gross_profit,
    'gross_margin', case when t.revenue = 0 then null else round(t.gross_profit::numeric / t.revenue, 4) end,
    'opex', t.opex,
    'other_income', t.other_income,
    'other_expense', t.other_expense,
    'net_profit', t.net_profit,
    'total_inflow', t.total_inflow,
    'total_outflow', t.total_outflow,
    'net_cash_flow', t.net_cash_flow
  )
  from (
    select
      coalesce(sum(s.revenue), 0)::bigint as revenue,
      coalesce(sum(s.cogs), 0)::bigint as cogs,
      coalesce(sum(s.gross_profit), 0)::bigint as gross_profit,
      coalesce(sum(s.opex), 0)::bigint as opex,
      coalesce(sum(s.other_income), 0)::bigint as other_income,
      coalesce(sum(s.other_expense), 0)::bigint as other_expense,
      coalesce(sum(s.net_profit), 0)::bigint as net_profit,
      coalesce(sum(s.total_inflow), 0)::bigint as total_inflow,
      coalesce(sum(s.total_outflow), 0)::bigint as total_outflow,
      coalesce(sum(s.net_cash_flow), 0)::bigint as net_cash_flow
    from reporting.daily_summary s
    where s.entry_date between p_from and p_to
  ) t
$$;

create function private.period_series(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', g.d::date,
        'revenue', coalesce(s.revenue, 0),
        'cogs', coalesce(s.cogs, 0),
        'opex', coalesce(s.opex, 0),
        'net_profit', coalesce(s.net_profit, 0),
        'total_inflow', coalesce(s.total_inflow, 0),
        'total_outflow', coalesce(s.total_outflow, 0),
        'net_cash_flow', coalesce(s.net_cash_flow, 0)
      )
      order by g.d
    ),
    '[]'::jsonb
  )
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g (d)
  left join reporting.daily_summary s on s.entry_date = g.d::date
$$;

create function private.period_breakdowns(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'inflow_by_category', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'name', x.category_name, 'code', x.category_code,
                                  'report_group', x.report_group, 'amount', x.amount)
               order by x.amount desc, x.category_name), '[]'::jsonb)
        from (
          select i.category_id, i.category_name, i.category_code, i.report_group, sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to
           group by 1, 2, 3, 4
        ) x
    ),
    'outflow_by_category', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'name', x.category_name, 'code', x.category_code,
                                  'report_group', x.report_group, 'amount', x.amount)
               order by x.amount desc, x.category_name), '[]'::jsonb)
        from (
          select o.category_id, o.category_name, o.category_code, o.report_group, sum(o.amount)::bigint as amount
            from reporting.outflows o
           where o.entry_date between p_from and p_to
           group by 1, 2, 3, 4
        ) x
    ),
    'inflow_by_subcategory', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'category_name', x.category_name,
                                  'subcategory_id', x.subcategory_id, 'name', x.subcategory_name,
                                  'code', x.subcategory_code, 'amount', x.amount)
               order by x.amount desc, x.subcategory_name), '[]'::jsonb)
        from (
          select i.category_id, i.category_name, i.subcategory_id, i.subcategory_name, i.subcategory_code,
                 sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to
           group by 1, 2, 3, 4, 5
        ) x
    ),
    'outflow_by_subcategory', (
      select coalesce(jsonb_agg(
               jsonb_build_object('category_id', x.category_id, 'category_name', x.category_name,
                                  'subcategory_id', x.subcategory_id, 'name', x.subcategory_name,
                                  'code', x.subcategory_code, 'amount', x.amount)
               order by x.amount desc, x.subcategory_name), '[]'::jsonb)
        from (
          select o.category_id, o.category_name, o.subcategory_id, o.subcategory_name, o.subcategory_code,
                 sum(o.amount)::bigint as amount
            from reporting.outflows o
           where o.entry_date between p_from and p_to
           group by 1, 2, 3, 4, 5
        ) x
    ),
    'sales_by', (
      select coalesce(jsonb_agg(
               jsonb_build_object('subcategory_id', x.subcategory_id, 'name', x.sales_by, 'amount', x.amount)
               order by x.amount desc, x.sales_by), '[]'::jsonb)
        from (
          select i.subcategory_id, i.sales_by, sum(i.amount)::bigint as amount
            from reporting.inflows i
           where i.entry_date between p_from and p_to and i.sales_by is not null
           group by 1, 2
        ) x
    ),
    'by_staff', (
      select coalesce(jsonb_agg(
               jsonb_build_object('user_id', x.user_id, 'name', coalesce(x.name, 'Sistem'),
                                  'total_inflow', x.total_inflow, 'total_outflow', x.total_outflow,
                                  'entries', x.entries)
               order by x.total_inflow desc, x.name), '[]'::jsonb)
        from (
          select m.created_by as user_id, m.created_by_name as name,
                 coalesce(sum(m.amount) filter (where m.direction = 'inflow'), 0)::bigint as total_inflow,
                 coalesce(sum(m.amount) filter (where m.direction = 'outflow'), 0)::bigint as total_outflow,
                 count(*) as entries
            from (
              select i.created_by, i.created_by_name, 'inflow'::text as direction, i.amount
                from reporting.inflows i
               where i.entry_date between p_from and p_to and not i.is_in_out_total
              union all
              select o.created_by, o.created_by_name, 'outflow', o.amount
                from reporting.outflows o
               where o.entry_date between p_from and p_to
            ) m
           group by 1, 2
        ) x
    )
  )
$$;

create function private.balances_as_of(p_date date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'is_default', a.is_default,
        'is_active', a.is_active,
        'balance', a.opening_balance + coalesce(
          (select sum(l.signed_amount) from reporting.ledger l where l.account_id = a.id and l.entry_date <= p_date),
          0
        )
      )
      order by a.sort_order, lower(a.name)
    ),
    '[]'::jsonb
  )
  from public.accounts a
$$;

create function public.get_account_balances()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  return jsonb_build_object(
    'as_of', now(),
    'accounts', (
      select coalesce(
               jsonb_agg(
                 jsonb_build_object(
                   'id', b.account_id,
                   'name', b.account_name,
                   'is_default', b.is_default,
                   'is_active', b.is_active,
                   'balance', b.balance
                 )
                 order by b.sort_order, lower(b.account_name)
               ),
               '[]'::jsonb
             )
        from reporting.account_balances b
       where private.can_use_account(b.account_id) and (b.is_active or private.is_manager())
    )
  );
end;
$$;

create function public.list_accounts_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  return (
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', a.id,
                 'name', a.name,
                 'opening_balance', a.opening_balance,
                 'is_default', a.is_default,
                 'is_active', a.is_active,
                 'sort_order', a.sort_order,
                 'version', a.version,
                 'balance', b.balance,
                 'in_use', (
                   exists (select 1 from public.inflows i where i.account_id = a.id)
                   or exists (select 1 from public.outflows o where o.account_id = a.id)
                   or exists (select 1 from public.transfers t where a.id in (t.source_account_id, t.destination_account_id))
                 )
               )
               order by a.sort_order, lower(a.name)
             ),
             '[]'::jsonb
           )
      from public.accounts a
      join reporting.account_balances b on b.account_id = a.id
  );
end;
$$;

create function public.get_dashboard(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_prev_from date;
  v_prev_to date;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  v_days := p_to - p_from + 1;
  v_prev_to := p_from - 1;
  v_prev_from := p_from - v_days;

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'previous_period', jsonb_build_object('from', v_prev_from, 'to', v_prev_to),
    'kpis', jsonb_build_object(
      'current', private.period_kpis(p_from, p_to),
      'previous', private.period_kpis(v_prev_from, v_prev_to)
    ),
    'series', private.period_series(p_from, p_to),
    'breakdowns', private.period_breakdowns(p_from, p_to),
    'balances', private.balances_as_of(p_to)
  );
end;
$$;

create function public.get_cash_book(p_account_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
  v_opening bigint;
  v_total_in bigint;
  v_total_out bigint;
  v_rows jsonb;
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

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

  select coalesce(jsonb_agg(r.row order by r.entry_date, r.sort_at, r.entry_id, r.movement), '[]'::jsonb)
    into v_rows
    from (
      select
        l.entry_date, l.sort_at, l.entry_id, l.movement,
        jsonb_build_object(
          'kind', l.entry_kind,
          'movement', l.movement,
          'id', l.entry_id,
          'entry_date', l.entry_date,
          'sort_at', l.sort_at,
          'category_name', l.category_name,
          'subcategory_name', l.subcategory_name,
          'sales_by', l.sales_by,
          'counter_account_name', l.counter_account_name,
          'note', l.note,
          'is_in_out', l.is_in_out,
          'is_in_out_total', l.is_in_out_total,
          'inflow', case when l.signed_amount > 0 then l.amount end,
          'outflow', case when l.signed_amount < 0 then l.amount end,
          'balance', v_opening + sum(l.signed_amount) over (
            order by l.entry_date, l.sort_at, l.entry_id, l.movement
            rows between unbounded preceding and current row
          ),
          'created_by_name', l.created_by_name
        ) as row
      from reporting.ledger l
      where l.account_id = p_account_id and l.entry_date between p_from and p_to
    ) r;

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

create function public.get_report_data(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();
  perform private.assert_range(p_from, p_to);

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'generated_at', now(),
    'kpis', private.period_kpis(p_from, p_to),
    'by_day', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'date', s.entry_date, 'revenue', s.revenue, 'cogs', s.cogs, 'gross_profit', s.gross_profit,
                 'opex', s.opex, 'other_income', s.other_income, 'other_expense', s.other_expense,
                 'net_profit', s.net_profit, 'total_inflow', s.total_inflow, 'total_outflow', s.total_outflow,
                 'net_cash_flow', s.net_cash_flow)
               order by s.entry_date), '[]'::jsonb)
        from reporting.daily_summary s
       where s.entry_date between p_from and p_to
    ),
    'by_month', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'month', m.month_start, 'revenue', m.revenue, 'cogs', m.cogs, 'gross_profit', m.gross_profit,
                 'opex', m.opex, 'other_income', m.other_income, 'other_expense', m.other_expense,
                 'net_profit', m.net_profit, 'total_inflow', m.total_inflow, 'total_outflow', m.total_outflow,
                 'net_cash_flow', m.net_cash_flow)
               order by m.month_start), '[]'::jsonb)
        from (
          select date_trunc('month', s.entry_date::timestamp)::date as month_start,
                 sum(s.revenue)::bigint as revenue, sum(s.cogs)::bigint as cogs,
                 sum(s.gross_profit)::bigint as gross_profit, sum(s.opex)::bigint as opex,
                 sum(s.other_income)::bigint as other_income, sum(s.other_expense)::bigint as other_expense,
                 sum(s.net_profit)::bigint as net_profit, sum(s.total_inflow)::bigint as total_inflow,
                 sum(s.total_outflow)::bigint as total_outflow, sum(s.net_cash_flow)::bigint as net_cash_flow
            from reporting.daily_summary s
           where s.entry_date between p_from and p_to
           group by 1
        ) m
    ),
    'breakdowns', private.period_breakdowns(p_from, p_to),
    'balances', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', a.id,
                 'name', a.name,
                 'opening', a.opening_balance + coalesce(m.before_period, 0),
                 'total_inflow', coalesce(m.total_inflow, 0),
                 'total_outflow', coalesce(m.total_outflow, 0),
                 'transfers_in', coalesce(m.transfers_in, 0),
                 'transfers_out', coalesce(m.transfers_out, 0),
                 'closing', a.opening_balance + coalesce(m.before_period, 0) + coalesce(m.in_period, 0)
               )
               order by a.sort_order, lower(a.name)), '[]'::jsonb)
        from public.accounts a
        left join lateral (
          select
            sum(l.signed_amount) filter (where l.entry_date < p_from) as before_period,
            sum(l.signed_amount) filter (where l.entry_date between p_from and p_to) as in_period,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'inflow') as total_inflow,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'outflow') as total_outflow,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'transfer_in') as transfers_in,
            sum(l.amount) filter (where l.entry_date between p_from and p_to and l.movement = 'transfer_out') as transfers_out
          from reporting.ledger l
          where l.account_id = a.id
        ) m on true
    ),
    'inflows', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', i.id, 'entry_date', i.entry_date, 'account_name', i.account_name,
                 'category_name', i.category_name, 'subcategory_name', i.subcategory_name,
                 'sales_by', i.sales_by, 'amount', i.amount, 'note', i.note,
                 'is_in_out_total', i.is_in_out_total, 'created_by_name', i.created_by_name)
               order by i.entry_date, i.sort_at), '[]'::jsonb)
        from reporting.inflows i
       where i.entry_date between p_from and p_to
    ),
    'outflows', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', o.id, 'entry_date', o.entry_date, 'account_name', o.account_name,
                 'category_name', o.category_name, 'subcategory_name', o.subcategory_name,
                 'amount', o.amount, 'note', o.note, 'is_in_out', o.is_in_out,
                 'created_by_name', o.created_by_name)
               order by o.entry_date, o.sort_at), '[]'::jsonb)
        from reporting.outflows o
       where o.entry_date between p_from and p_to
    ),
    'transfers', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', t.id, 'entry_date', t.entry_date, 'source_account_name', t.source_account_name,
                 'destination_account_name', t.destination_account_name, 'amount', t.amount,
                 'note', t.note, 'created_by_name', t.created_by_name)
               order by t.entry_date, t.sort_at), '[]'::jsonb)
        from reporting.transfers t
       where t.entry_date between p_from and p_to
    )
  );
end;
$$;

-- Built from the base tables, not the reporting views, so voided rows and the audit trail are kept.
create function public.get_full_backup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_manager();

  return jsonb_build_object(
    'generated_at', now(),
    'timezone', private.app_timezone(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]'::jsonb) from public.profiles t),
    'accounts', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order, t.name), '[]'::jsonb) from public.accounts t),
    'account_access', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.account_access t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.kind, t.sort_order, t.name), '[]'::jsonb) from public.categories t),
    'subcategories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.category_id, t.sort_order, t.name), '[]'::jsonb) from public.subcategories t),
    'inflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.inflows t),
    'outflows', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.outflows t),
    'transfers', (select coalesce(jsonb_agg(to_jsonb(t) order by t.entry_date, t.sort_at), '[]'::jsonb) from public.transfers t),
    'change_requests', (select coalesce(jsonb_agg(to_jsonb(t) order by t.requested_at), '[]'::jsonb) from public.change_requests t),
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from private.audit_log t)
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
       and p.proname in (
         'get_account_balances', 'list_accounts_admin', 'get_dashboard',
         'get_cash_book', 'get_report_data', 'get_full_backup'
       )
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end;
$$;
