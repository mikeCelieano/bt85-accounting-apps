create extension if not exists citext with schema extensions;

create schema if not exists private;
create schema if not exists reporting;

revoke all on schema private from public;
revoke all on schema reporting from public;
grant usage on schema private to authenticated;

alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

drop extension if exists pg_graphql;

create function private.app_timezone()
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select 'Asia/Jakarta'::text $$;

create function private.today_local()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone private.app_timezone())::date $$;

-- Staff see entries from the first day of the previous month.
create function private.staff_window_start()
returns date
language sql
stable
set search_path = ''
as $$ select (date_trunc('month', private.today_local()::timestamp) - interval '1 month')::date $$;

-- Writes made outside a user session (service key, seeds) name their actor through this setting.
create function private.actor_id()
returns uuid
language sql
stable
set search_path = ''
as $$ select coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid) $$;

create function private.clean_text(p_value text, p_max integer, p_required boolean default false)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_value text := nullif(btrim(p_value, E' \t\r\n'), '');
begin
  if v_value is null then
    if p_required then
      raise exception 'invalid_text';
    end if;
    return null;
  end if;
  if char_length(v_value) > p_max then
    raise exception 'invalid_text';
  end if;
  return v_value;
end;
$$;

create function private.assert_amount(p_amount bigint)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_amount is null or p_amount < 1 or p_amount > 999999999999 then
    raise exception 'invalid_amount';
  end if;
end;
$$;

create function private.json_uuid(p_json jsonb, p_key text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return (p_json ->> p_key)::uuid;
exception when invalid_text_representation then
  raise exception 'invalid_text';
end;
$$;

create function private.json_date(p_json jsonb, p_key text)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  return (p_json ->> p_key)::date;
exception when invalid_datetime_format or datetime_field_overflow then
  raise exception 'invalid_text';
end;
$$;

create function private.json_amount(p_json jsonb, p_key text)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
begin
  return (p_json ->> p_key)::bigint;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid_amount';
end;
$$;
