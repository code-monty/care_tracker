begin;
select plan(21);

insert into auth.users(id,email) values ('e1000000-0000-0000-0000-000000000001','bp-admin@example.test');
update public.profiles set role='admin', status='active' where id='e1000000-0000-0000-0000-000000000001';
insert into public.attorneys(id,full_name,contact_no,email) values ('e2000000-0000-0000-0000-000000000001','Fake BP Lawyer','0912-345-6789','bp-lawyer@example.test');

insert into public.clients(id,full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address,attorney_id,created_by) values
('e3000000-0000-0000-0000-000000000001','Fake BP Client A','1990-01-01','Male','Mandaluyong City','0912-345-6789','bp-a@example.test','Fake Petitioner FB','Fake address','e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001');
insert into public.respondents(client_id,full_name,birthdate,sex,birthplace,contact_no,email,facebook_account,address) values
('e3000000-0000-0000-0000-000000000001','Fake BP Respondent A','1991-01-01','Female','Quezon City','0912-345-6789','bp-resp-a@example.test',null,'Fake address');

select is((select birthplace from public.clients where id='e3000000-0000-0000-0000-000000000001'),'Mandaluyong City','petitioner birthplace persists');
select is((select facebook_account from public.clients where id='e3000000-0000-0000-0000-000000000001'),'Fake Petitioner FB','petitioner facebook persists');
select is((select birthplace from public.respondents where client_id='e3000000-0000-0000-0000-000000000001'),'Quezon City','respondent birthplace persists');
select is((select facebook_account from public.respondents where client_id='e3000000-0000-0000-0000-000000000001'),null,'respondent facebook is optional');

select throws_ok($$insert into public.clients(full_name,birthdate,sex,contact_no,email,address,attorney_id,created_by) values ('Fake Missing BP','1990-01-02','Male','0912-345-6789','missing-bp@example.test','Fake address','e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001')$$,'P0001','Birthplace is required','new petitioner requires birthplace');
select throws_ok($$insert into public.respondents(client_id,full_name,birthdate,sex,birthplace,contact_no,email,address) values ('e3000000-0000-0000-0000-000000000001','Fake Missing BP Resp','1991-01-02','Female','   ','0912-345-6789','missing-bp-resp@example.test','Fake address')$$,'P0001','Birthplace is required','new respondent rejects blank birthplace');
select throws_ok($$update public.clients set birthplace=null where id='e3000000-0000-0000-0000-000000000001'$$,'P0001','Birthplace is required','recorded petitioner birthplace cannot be cleared');
select throws_ok($$update public.respondents set birthplace='  ' where client_id='e3000000-0000-0000-0000-000000000001'$$,'P0001','Birthplace is required','recorded respondent birthplace cannot be cleared');
select throws_ok($$update public.clients set facebook_account=repeat('a',201) where id='e3000000-0000-0000-0000-000000000001'$$,'23514',null,'overlong facebook rejected');

-- Simulate legacy rows that existed before birthplace/facebook_account were added.
alter table public.clients disable trigger clients_birthplace_guard;
alter table public.respondents disable trigger respondents_birthplace_guard;
insert into public.clients(id,full_name,birthdate,sex,contact_no,email,address,attorney_id,created_by) values
('e3000000-0000-0000-0000-000000000002','Fake Legacy BP Client','1990-01-03','Male','0912-345-6789','legacy-bp@example.test','Fake address','e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001');
insert into public.respondents(client_id,full_name,birthdate,sex,contact_no,email,address) values
('e3000000-0000-0000-0000-000000000002','Fake Legacy BP Respondent','1991-01-03','Female','0912-345-6789','legacy-bp-resp@example.test','Fake address');
alter table public.clients enable trigger clients_birthplace_guard;
alter table public.respondents enable trigger respondents_birthplace_guard;

select is((select birthplace from public.clients where id='e3000000-0000-0000-0000-000000000002'),null,'legacy petitioner birthplace starts null');
select is((select birthplace from public.respondents where client_id='e3000000-0000-0000-0000-000000000002'),null,'legacy respondent birthplace starts null');

select set_config('role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);

select lives_ok($$select public.save_client_record('e3000000-0000-0000-0000-000000000002','{"petitionerName":"Fake Legacy BP Edited","petitionerBirthdate":"1990-01-03","petitionerContact":"0912-345-6789","petitionerEmail":"legacy-bp@example.test","petitionerAddress":"Fake address","respondentName":"Fake Legacy BP Respondent","respondentBirthdate":"1991-01-03","respondentContact":"0912-345-6789","respondentEmail":"legacy-bp-resp@example.test","respondentAddress":"Fake address"}'::jsonb,'keep')$$,'unrelated edit preserves legacy null birthplace');
select is((select birthplace from public.clients where id='e3000000-0000-0000-0000-000000000002'),null,'legacy petitioner birthplace stays null after unrelated edit');
select is((select birthplace from public.respondents where client_id='e3000000-0000-0000-0000-000000000002'),null,'legacy respondent birthplace stays null after unrelated edit');

select lives_ok($$select public.save_client_record('e3000000-0000-0000-0000-000000000002','{"petitionerName":"Fake Legacy BP Edited","petitionerBirthdate":"1990-01-03","petitionerBirthplace":"Pasig City","petitionerContact":"0912-345-6789","petitionerEmail":"legacy-bp@example.test","petitionerFacebook":"fb.com/legacy.bp","petitionerAddress":"Fake address","respondentName":"Fake Legacy BP Respondent","respondentBirthdate":"1991-01-03","respondentBirthplace":"Makati City","respondentContact":"0912-345-6789","respondentEmail":"legacy-bp-resp@example.test","respondentFacebook":"","respondentAddress":"Fake address"}'::jsonb,'keep')$$,'later birthplace and facebook values can be saved');
select is((select birthplace from public.clients where id='e3000000-0000-0000-0000-000000000002'),'Pasig City','later petitioner birthplace persists');
select is((select facebook_account from public.clients where id='e3000000-0000-0000-0000-000000000002'),'fb.com/legacy.bp','petitioner facebook persists');
select is((select birthplace from public.respondents where client_id='e3000000-0000-0000-0000-000000000002'),'Makati City','later respondent birthplace persists');
select is((select facebook_account from public.respondents where client_id='e3000000-0000-0000-0000-000000000002'),null,'blank respondent facebook normalizes to null');

select lives_ok($$select public.create_client_record('{"petitionerName":"Fake RPC BP Client","petitionerBirthdate":"1990-02-02","petitionerSex":"Female","petitionerBirthplace":"Cebu City","petitionerContact":"0912-345-6789","petitionerEmail":"rpc-bp@example.test","petitionerFacebook":"RPC FB","petitionerAddress":"Fake address","respondentName":"Fake RPC BP Resp","respondentBirthdate":"1991-02-02","respondentSex":"Male","respondentBirthplace":"Davao City","respondentContact":"0912-345-6789","respondentEmail":"rpc-bp-resp@example.test","respondentFacebook":"","respondentAddress":"Fake address"}'::jsonb,'e2000000-0000-0000-0000-000000000001')$$,'create_client_record accepts birthplace and optional facebook');
select is((select birthplace from public.clients where email='rpc-bp@example.test'),'Cebu City','RPC petitioner birthplace persists');

select * from finish();
rollback;
