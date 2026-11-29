-- Keep earlier records unknown; require a birthplace for newly inserted people while keeping Facebook account optional.
alter table public.clients
  add column birthplace text
    constraint clients_birthplace_length check (birthplace is null or length(trim(birthplace)) between 1 and 200),
  add column facebook_account text
    constraint clients_facebook_account_length check (facebook_account is null or length(trim(facebook_account)) between 1 and 200);

alter table public.respondents
  add column birthplace text
    constraint respondents_birthplace_length check (birthplace is null or length(trim(birthplace)) between 1 and 200),
  add column facebook_account text
    constraint respondents_facebook_account_length check (facebook_account is null or length(trim(facebook_account)) between 1 and 200);

create function public.guard_person_birthplace() returns trigger
language plpgsql set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    if new.birthplace is null or length(trim(new.birthplace)) = 0 then
      raise exception 'Birthplace is required';
    end if;
  elsif old.birthplace is not null and (new.birthplace is null or length(trim(new.birthplace)) = 0) then
    raise exception 'Birthplace is required';
  end if;
  return new;
end; $$;

create trigger clients_birthplace_guard before insert or update of birthplace on public.clients
for each row execute function public.guard_person_birthplace();
create trigger respondents_birthplace_guard before insert or update of birthplace on public.respondents
for each row execute function public.guard_person_birthplace();

create or replace function public.create_client_record(p_client jsonb, p_attorney_id uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_attorney_id uuid; v_client_id uuid; v_user_id uuid;
begin
  v_user_id := auth.uid();
  if not public.can_manage_records(v_user_id) then raise exception 'Access denied'; end if;
  if p_attorney_id is null then
    insert into public.attorneys(full_name,contact_no,email)
    values(p_client->>'attorneyName',p_client->>'attorneyContact',p_client->>'attorneyEmail')
    returning id into v_attorney_id;
  else
    select id into v_attorney_id from public.attorneys where id = p_attorney_id and not is_archived;
    if v_attorney_id is null then raise exception 'Attorney unavailable'; end if;
  end if;
  insert into public.clients(full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address,attorney_id,created_by)
  values(
    p_client->>'petitionerName',
    (p_client->>'petitionerBirthdate')::date,
    p_client->>'petitionerSex',
    nullif(trim(p_client->>'petitionerBirthplace'), ''),
    p_client->>'petitionerContact',
    p_client->>'petitionerEmail',
    nullif(trim(p_client->>'petitionerFacebook'), ''),
    p_client->>'petitionerAddress',
    v_attorney_id,
    v_user_id
  )
  returning id into v_client_id;
  insert into public.respondents(client_id,full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address)
  values(
    v_client_id,
    p_client->>'respondentName',
    (p_client->>'respondentBirthdate')::date,
    p_client->>'respondentSex',
    nullif(trim(p_client->>'respondentBirthplace'), ''),
    p_client->>'respondentContact',
    p_client->>'respondentEmail',
    nullif(trim(p_client->>'respondentFacebook'), ''),
    p_client->>'respondentAddress'
  );
  return v_client_id;
end; $$;

create or replace function public.save_client_record(p_id uuid, p_client jsonb, p_attorney_mode text, p_attorney_id uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare chosen_attorney_id uuid;
begin
  if not public.can_manage_records(auth.uid()) then raise exception 'Access denied'; end if;
  if p_attorney_mode = 'keep' then
    if p_attorney_id is not null then raise exception 'Invalid attorney selection'; end if;
    select attorney_id into chosen_attorney_id from public.clients where id = p_id and not is_archived for update;
    if not found then raise exception 'Client unavailable'; end if;
  elsif p_attorney_mode = 'existing' then
    if p_attorney_id is null then raise exception 'Select an available attorney'; end if;
    select id into chosen_attorney_id from public.attorneys where id = p_attorney_id and not is_archived for share;
    if not found then raise exception 'Select an available attorney'; end if;
  elsif p_attorney_mode = 'new' then
    if p_attorney_id is not null then raise exception 'Invalid attorney selection'; end if;
    insert into public.attorneys(full_name, contact_no, email)
      values (p_client->>'attorneyName', p_client->>'attorneyContact', p_client->>'attorneyEmail')
      returning id into chosen_attorney_id;
  else
    raise exception 'Invalid attorney choice';
  end if;

  update public.clients set
    full_name = p_client->>'petitionerName', birthdate = (p_client->>'petitionerBirthdate')::date,
    sex = coalesce(p_client->>'petitionerSex', sex),
    birthplace = coalesce(nullif(trim(p_client->>'petitionerBirthplace'), ''), birthplace),
    contact_no = p_client->>'petitionerContact', email = p_client->>'petitionerEmail',
    facebook_account = nullif(trim(p_client->>'petitionerFacebook'), ''),
    address = p_client->>'petitionerAddress', attorney_id = chosen_attorney_id
  where id = p_id and not is_archived;
  if not found then raise exception 'Client unavailable'; end if;
  update public.respondents set
    full_name = p_client->>'respondentName', birthdate = (p_client->>'respondentBirthdate')::date,
    sex = coalesce(p_client->>'respondentSex', sex),
    birthplace = coalesce(nullif(trim(p_client->>'respondentBirthplace'), ''), birthplace),
    contact_no = p_client->>'respondentContact', email = p_client->>'respondentEmail',
    facebook_account = nullif(trim(p_client->>'respondentFacebook'), ''),
    address = p_client->>'respondentAddress'
  where client_id = p_id;
  if not found then raise exception 'Respondent unavailable'; end if;
  return chosen_attorney_id;
end; $$;
