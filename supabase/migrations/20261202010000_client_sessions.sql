-- Client Session Dates: per-client session tracking under Status on Client Information.
create table public.client_sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  session_label text not null check (length(trim(session_label)) between 1 and 80),
  session_date date not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_sessions_client_date on public.client_sessions(client_id, session_date, created_at);

create function public.guard_client_session() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_manage_records(auth.uid()) then
    raise exception 'Access denied';
  end if;
  if not exists (select 1 from public.clients where id = new.client_id and not is_archived) then
    raise exception 'Client unavailable';
  end if;
  new.session_label := trim(new.session_label);
  if TG_OP = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
  elsif TG_OP = 'UPDATE' then
    if new.id is distinct from old.id
      or new.client_id is distinct from old.client_id
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Session metadata cannot be changed';
    end if;
  end if;
  return new;
end; $$;

create trigger client_sessions_guard before insert or update on public.client_sessions
  for each row execute function public.guard_client_session();
create trigger client_sessions_updated_at before update on public.client_sessions
  for each row execute function public.set_updated_at();
create trigger client_sessions_audit after insert or update or delete on public.client_sessions
  for each row execute function public.audit_record_change();

alter table public.client_sessions enable row level security;
create policy client_sessions_read_active on public.client_sessions for select to authenticated
  using (public.is_active_user(auth.uid()));
create policy client_sessions_insert_managers on public.client_sessions for insert to authenticated
  with check (
    public.can_manage_records(auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and not c.is_archived)
  );
create policy client_sessions_update_managers on public.client_sessions for update to authenticated
  using (public.can_manage_records(auth.uid()))
  with check (public.can_manage_records(auth.uid()));
create policy client_sessions_delete_managers on public.client_sessions for delete to authenticated
  using (
    public.can_manage_records(auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and not c.is_archived)
  );

revoke all on public.client_sessions from anon, authenticated;
grant select, insert, update (session_label, session_date), delete on public.client_sessions to authenticated;
