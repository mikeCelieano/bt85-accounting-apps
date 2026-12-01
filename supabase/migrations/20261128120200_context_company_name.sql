create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_profile record;
  v_accounts jsonb;
begin
  select p.username, p.name, p.role, p.password_changed_at
    into v_profile
    from public.profiles p where p.user_id = v_uid;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('id', a.id, 'name', a.name, 'is_default', a.is_default)
             order by a.sort_order, lower(a.name)
           ),
           '[]'::jsonb
         )
    into v_accounts
    from public.accounts a
   where a.is_active and private.can_use_account(a.id);

  return jsonb_build_object(
    'user_id', v_uid,
    'username', v_profile.username,
    'name', v_profile.name,
    'role', v_profile.role,
    'password_change_recommended', v_profile.password_changed_at is null,
    'today', private.today_local(),
    'window_start', private.staff_window_start(),
    -- Staff cannot read the company profile table; the name alone is safe to share for the sidebar title.
    'company_name', (select c.name from public.company_profile c where c.id),
    'accounts', v_accounts
  );
end;
$$;
