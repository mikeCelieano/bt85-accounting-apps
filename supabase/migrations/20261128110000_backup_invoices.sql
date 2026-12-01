-- Signature and logo images stay out of the export, including their copies inside the audit trail.
create or replace function public.get_full_backup()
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
    'customers', (select coalesce(jsonb_agg(to_jsonb(t) order by lower(t.name), t.id), '[]'::jsonb) from public.customers t),
    'company_profile', (select coalesce(jsonb_agg(to_jsonb(t) - 'id' - 'logo_data_url'), '[]'::jsonb) from public.company_profile t),
    'invoices', (select coalesce(jsonb_agg(to_jsonb(t) order by t.invoice_date, t.number), '[]'::jsonb) from public.invoices t),
    'invoice_items', (
      select coalesce(jsonb_agg(to_jsonb(t) order by i.invoice_date, i.number, t.position), '[]'::jsonb)
        from public.invoice_items t
        join public.invoices i on i.id = t.invoice_id
    ),
    'audit_log', (
      select coalesce(
               jsonb_agg(
                 to_jsonb(t) || jsonb_build_object(
                   'old_data', t.old_data - 'image_data_url' - 'logo_data_url',
                   'new_data', t.new_data - 'image_data_url' - 'logo_data_url'
                 )
                 order by t.id
               ),
               '[]'::jsonb
             )
        from private.audit_log t
    )
  );
end;
$$;
