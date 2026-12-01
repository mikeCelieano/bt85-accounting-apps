-- 'transactions' clears the business data and keeps accounts, company profile and signatures.
-- 'full' also removes every profile except the caller's, the company profile and all signatures.
-- The caller's auth user and every other auth user are removed by the admin-users function afterwards.
create function public.admin_reset_data(p_actor uuid, p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed uuid[] := '{}';
begin
  if p_mode is null or p_mode not in ('transactions', 'full') then
    raise exception 'invalid_request';
  end if;
  if p_actor is null then
    raise exception 'forbidden';
  end if;
  perform private.use_manager_actor(p_actor);
  perform pg_advisory_xact_lock(hashtextextended('managers', 0));

  -- One statement, so the foreign keys between these tables are satisfied; row guards do not fire on truncate.
  truncate table
    public.invoice_items, public.invoices, public.invoice_counters, public.customers,
    public.change_requests, public.inflows, public.outflows, public.transfers,
    public.account_access, public.accounts;

  delete from public.subcategories where not is_system;
  delete from public.categories where not is_system;

  if p_mode = 'full' then
    -- Park the changed names first: a swap between two system rows would otherwise hit the unique name index.
    update public.categories c
       set name = '~' || c.code
      from (values ('REVENUE', 'Pendapatan'), ('SALES_TO', 'Sales TO'), ('PURCHASE', 'Pembelian'), ('OPERATIONAL', 'Operasional')) as v (code, name)
     where c.code = v.code and c.name <> v.name;
    update public.subcategories s
       set name = '~' || s.code
      from (values ('OTHERS', 'Lainnya'), ('IN_OUT', 'In-Out')) as v (code, name)
     where s.code = v.code and s.name <> v.name;

    update public.categories c
       set name = v.name, sort_order = v.sort_order
      from (values ('REVENUE', 'Pendapatan', 10), ('SALES_TO', 'Sales TO', 20), ('PURCHASE', 'Pembelian', 10), ('OPERATIONAL', 'Operasional', 20)) as v (code, name, sort_order)
     where c.code = v.code and (c.name, c.sort_order) is distinct from (v.name, v.sort_order);
    update public.subcategories s
       set name = v.name, sort_order = v.sort_order
      from (values ('OTHERS', 'Lainnya', 1000), ('IN_OUT', 'In-Out', 900)) as v (code, name, sort_order)
     where s.code = v.code and (s.name, s.sort_order) is distinct from (v.name, v.sort_order);

    -- The explicit WHERE clauses keep these working under the API's safe-update setting.
    delete from public.manager_signatures where true;
    delete from public.company_profile where true;

    -- The audit-field triggers keep created_by, so the references to the accounts about to go are cleared with them off.
    alter table public.profiles disable trigger profiles_set_audit_fields;
    alter table public.categories disable trigger categories_set_audit_fields;
    alter table public.subcategories disable trigger subcategories_set_audit_fields;
    update public.profiles set created_by = null, updated_by = null where user_id = p_actor;
    update public.categories set created_by = null, updated_by = null where true;
    update public.subcategories set created_by = null, updated_by = null where true;
    alter table public.profiles enable trigger profiles_set_audit_fields;
    alter table public.categories enable trigger categories_set_audit_fields;
    alter table public.subcategories enable trigger subcategories_set_audit_fields;

    with gone as (delete from public.profiles where user_id <> p_actor returning user_id)
    select coalesce(array_agg(user_id), '{}') into v_removed from gone;
  end if;

  -- The audit log is append-only for everyone else; the guard is lifted only inside this transaction.
  alter table private.audit_log disable trigger audit_log_no_truncate;
  truncate table private.audit_log;
  alter table private.audit_log enable trigger audit_log_no_truncate;
  insert into private.audit_log (table_name, row_id, action, old_data, changed_by)
  values ('reset_data', p_mode, 'DELETE', jsonb_build_object('mode', p_mode), p_actor);

  return jsonb_build_object('mode', p_mode, 'removed_user_ids', to_jsonb(v_removed));
end;
$$;

revoke all on function public.admin_reset_data(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_reset_data(uuid, text) to service_role;
