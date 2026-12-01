-- A null actor is a trusted service-key caller, used to create the first managers before any exist.
create or replace function private.use_manager_actor(p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor is null then
    perform set_config('app.actor', '', true);
    return;
  end if;

  if not exists (
    select 1 from public.profiles p where p.user_id = p_actor and p.role = 'manager' and p.is_active
  ) then
    raise exception 'forbidden';
  end if;
  perform set_config('app.actor', p_actor::text, true);
end;
$$;
