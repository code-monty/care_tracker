begin;
select plan(16);

insert into auth.users(id,email) values
('c1000000-0000-0000-0000-000000000001','sess-admin@example.test'),
('c1000000-0000-0000-0000-000000000002','sess-secretary@example.test'),
('c1000000-0000-0000-0000-000000000003','sess-staff@example.test'),
('c1000000-0000-0000-0000-000000000004','sess-disabled@example.test');
update public.profiles set full_name='Fake Sess Admin',role='admin',status='active' where id='c1000000-0000-0000-0000-000000000001';
update public.profiles set full_name='Fake Sess Secretary',role='secretary',status='active' where id='c1000000-0000-0000-0000-000000000002';
update public.profiles set full_name='Fake Sess Staff',role='staff',status='active' where id='c1000000-0000-0000-0000-000000000003';
update public.profiles set role='staff',status='disabled' where id='c1000000-0000-0000-0000-000000000004';

insert into public.attorneys(id,full_name,contact_no,email) values
('c2000000-0000-0000-0000-000000000001','Fake Sess Lawyer','0912-345-6789','sess-lawyer@example.test');
insert into public.clients(id,full_name,birthdate,sex,birthplace,contact_no,email,address,attorney_id,created_by) values
('c3000000-0000-0000-0000-000000000001','Fake Sess Client','1990-01-01','Male','Manila','0912-345-6789','sess-client@example.test','Fake address','c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001'),
('c3000000-0000-0000-0000-000000000002','Fake Archived Sess Client','1990-01-01','Female','Manila','0912-345-6789','sess-arch@example.test','Fake address','c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001');
update public.clients set is_archived=true where id='c3000000-0000-0000-0000-000000000002';

-- Admin can insert, update, delete, and audit logs are written
select set_config('role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"c1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);

select lives_ok($$insert into public.client_sessions(id,client_id,session_label,session_date,created_by) values ('c4000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000001',' 1st Session ','2025-03-24','c1000000-0000-0000-0000-000000000003')$$, 'Admin can insert client session');
select is((select session_label from public.client_sessions where id='c4000000-0000-0000-0000-000000000001'), '1st Session', 'Session label is trimmed on insert');
select is((select created_by from public.client_sessions where id='c4000000-0000-0000-0000-000000000001'), 'c1000000-0000-0000-0000-000000000001'::uuid, 'created_by is forced to auth.uid()');
select is((select count(*) from public.activity_log where entity_type='client_sessions' and action='create' and entity_id='c4000000-0000-0000-0000-000000000001')::int, 1, 'Insert writes create activity_log');
select throws_ok($$insert into public.client_sessions(client_id,session_label,session_date) values ('c3000000-0000-0000-0000-000000000002','1st Session','2025-04-01')$$, 'P0001', 'Client unavailable', 'Cannot insert session for archived client');

-- Secretary can insert, update, and delete
select set_config('request.jwt.claims','{"sub":"c1000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select lives_ok($$insert into public.client_sessions(id,client_id,session_label,session_date) values ('c4000000-0000-0000-0000-000000000002','c3000000-0000-0000-0000-000000000001','2nd Session','2025-09-10')$$, 'Secretary can insert client session');
select lives_ok($$update public.client_sessions set session_label='2nd Session (Updated)', session_date='2025-09-11' where id='c4000000-0000-0000-0000-000000000002'$$, 'Secretary can update client session');
select lives_ok($$delete from public.client_sessions where id='c4000000-0000-0000-0000-000000000002'$$, 'Secretary can delete client session');

-- Admin can see update and delete audit logs written by Secretary actions
select set_config('request.jwt.claims','{"sub":"c1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is((select count(*) from public.activity_log where entity_type='client_sessions' and action='update' and entity_id='c4000000-0000-0000-0000-000000000002')::int, 1, 'Update writes update activity_log');
select is((select count(*) from public.activity_log where entity_type='client_sessions' and action='delete' and entity_id='c4000000-0000-0000-0000-000000000002')::int, 1, 'Delete writes delete activity_log');

-- Staff can read but cannot insert, update, or delete
select set_config('request.jwt.claims','{"sub":"c1000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select is((select count(*) from public.client_sessions where client_id='c3000000-0000-0000-0000-000000000001')::int, 1, 'Staff can read client sessions');
select throws_ok($$insert into public.client_sessions(client_id,session_label,session_date) values ('c3000000-0000-0000-0000-000000000001','3rd Session','2026-08-02')$$, 'P0001', 'Access denied', 'Staff cannot insert client session');
update public.client_sessions set session_label='Forged' where id='c4000000-0000-0000-0000-000000000001';
select is((select session_label from public.client_sessions where id='c4000000-0000-0000-0000-000000000001'), '1st Session', 'Staff cannot update client session');
delete from public.client_sessions where id='c4000000-0000-0000-0000-000000000001';
select is((select count(*) from public.client_sessions where id='c4000000-0000-0000-0000-000000000001')::int, 1, 'Staff cannot delete client session');

-- Disabled and anon users denied
select set_config('request.jwt.claims','{"sub":"c1000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select is((select count(*) from public.client_sessions)::int, 0, 'Disabled user cannot read client sessions');
select set_config('role','anon',true);
select throws_ok($$select * from public.client_sessions$$, '42501', null, 'Anonymous user cannot read client sessions');

select * from finish();
rollback;
