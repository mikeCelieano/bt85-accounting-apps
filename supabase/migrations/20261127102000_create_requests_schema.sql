alter table public.change_requests
  alter column entry_id drop not null,
  alter column entry_version drop not null;

alter table public.change_requests
  drop constraint change_requests_type_check,
  drop constraint change_requests_changes_match_type,
  add constraint change_requests_type_check check (request_type in ('create', 'edit', 'void')),
  add constraint change_requests_changes_match_type check ((request_type <> 'void') = (proposed_changes is not null)),
  add constraint change_requests_create_has_no_entry check ((request_type = 'create') = (entry_id is null)),
  add constraint change_requests_create_has_no_version check ((request_type = 'create') = (entry_version is null));

drop index public.change_requests_one_pending_key;
create unique index change_requests_one_pending_key on public.change_requests (entry_kind, entry_id)
  where status = 'pending' and request_type <> 'create';

-- An approved create request records the requester as author; rows derived by the In-Out sync keep the approving actor.
create or replace function private.set_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_actor uuid := private.actor_id();
  v_author uuid;
begin
  if tg_op = 'INSERT' then
    if tg_table_name in ('inflows', 'outflows', 'transfers')
       and coalesce(current_setting('app.in_out_sync', true), '') <> 'on' then
      v_author := nullif(current_setting('app.created_by', true), '')::uuid;
    end if;
    new.created_at := now();
    new.created_by := coalesce(v_author, v_actor);
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  new.updated_by := v_actor;
  return new;
end;
$$;
