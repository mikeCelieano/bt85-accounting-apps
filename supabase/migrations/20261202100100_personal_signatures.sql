-- A signature belongs to its manager: only the signed-in manager, and only one who signs invoices, can save or remove it.
-- Reading stays open to every manager because an invoice PDF is built on the device of whoever downloads it.
drop function public.save_signature(uuid, text);
drop function public.delete_signature(uuid);

create function public.save_signature(p_image_data_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
  v_image text;
  v_name text;
begin
  select p.name into v_name
    from public.profiles p
   where p.user_id = v_uid and p.is_active and p.role = 'manager' and p.signs_invoices;
  if not found then
    raise exception 'forbidden';
  end if;

  v_image := private.clean_image(p_image_data_url, 307200);
  if v_image is null then
    raise exception 'invalid_text';
  end if;

  insert into public.manager_signatures (user_id, image_data_url)
  values (v_uid, v_image)
  on conflict (user_id) do update set image_data_url = excluded.image_data_url;

  return jsonb_build_object('user_id', v_uid, 'name', v_name, 'has_signature', true);
end;
$$;

create function public.delete_signature()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_manager();
begin
  if not exists (
    select 1 from public.profiles p where p.user_id = v_uid and p.is_active and p.role = 'manager' and p.signs_invoices
  ) then
    raise exception 'forbidden';
  end if;
  delete from public.manager_signatures where user_id = v_uid;
end;
$$;

revoke all on function public.save_signature(text) from public, anon;
revoke all on function public.delete_signature() from public, anon;
grant execute on function public.save_signature(text) to authenticated;
grant execute on function public.delete_signature() to authenticated;

-- A deleted account's signature stays on file because invoices it signed are printed with that image again.
-- It never shows in settings: only active managers who sign are listed.
create or replace function private.profile_admin_json(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.user_id,
    'username', p.username,
    'name', p.name,
    'phone_number', p.phone_number,
    'email', p.email,
    'role', p.role,
    'note', p.note,
    'is_active', p.is_active,
    'signs_invoices', p.signs_invoices,
    'has_signature', exists (select 1 from public.manager_signatures s where s.user_id = p.user_id),
    'password_changed_at', p.password_changed_at,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'version', p.version,
    'account_ids', coalesce(
      (select jsonb_agg(a.account_id order by a.account_id) from public.account_access a where a.user_id = p.user_id),
      '[]'::jsonb
    )
  )
  from public.profiles p
  where p.user_id = p_user_id
$$;
