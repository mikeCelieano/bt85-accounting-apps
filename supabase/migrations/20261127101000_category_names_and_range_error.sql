drop policy categories_select on public.categories;
create policy categories_select on public.categories
  for select to authenticated
  using ((select private.is_active_user()));

drop policy subcategories_select on public.subcategories;
create policy subcategories_select on public.subcategories
  for select to authenticated
  using ((select private.is_active_user()));

create or replace function private.assert_range(p_from date, p_to date)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid_text';
  end if;
  if p_to - p_from > 400 then
    raise exception 'invalid_range';
  end if;
end;
$$;
