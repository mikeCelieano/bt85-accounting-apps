-- Staff see, and may request changes for, today and the 7 days before it (e.g. 21/11 to 28/11 on 28/11).
create or replace function private.staff_window_start()
returns date
language sql
stable
set search_path = ''
as $$ select private.today_local() - 7 $$;
