begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('91000000-0000-0000-0000-000000000001','authenticated','authenticated','owner-m@test.invalid','',now(),'{}','{"display_name":"Owner M"}',now(),now()),
 ('91000000-0000-0000-0000-000000000002','authenticated','authenticated','admin-m@test.invalid','',now(),'{}','{"display_name":"Admin M"}',now(),now()),
 ('91000000-0000-0000-0000-000000000003','authenticated','authenticated','natural-m@test.invalid','',now(),'{}','{"display_name":"Natural M"}',now(),now()),
 ('91000000-0000-0000-0000-000000000004','authenticated','authenticated','owner-n@test.invalid','',now(),'{}','{"display_name":"Owner N"}',now(),now()),
 ('91000000-0000-0000-0000-000000000005','authenticated','authenticated','wrong-email@test.invalid','',now(),'{}','{"display_name":"Wrong Email"}',now(),now()),
 ('91000000-0000-0000-0000-000000000006','authenticated','authenticated','expired-user@test.invalid','',now(),'{}','{"display_name":"Expired User"}',now(),now());
update public.profiles set account_type='business' where id in ('91000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000004');
insert into public.companies(id,name,created_by) values
 ('92000000-0000-0000-0000-000000000001','Empresa M','91000000-0000-0000-0000-000000000001'),
 ('92000000-0000-0000-0000-000000000002','Empresa N','91000000-0000-0000-0000-000000000004');
insert into public.company_memberships(id,company_id,user_id,role,created_by) values
 ('93000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','owner','91000000-0000-0000-0000-000000000001'),
 ('93000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000002','admin','91000000-0000-0000-0000-000000000001'),
 ('93000000-0000-0000-0000-000000000003','92000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000004','owner','91000000-0000-0000-0000-000000000004');

select ok((select relrowsecurity from pg_class where oid='public.company_invitations'::regclass),'RLS protege las invitaciones');
select ok(has_function_privilege('authenticated','public.create_company_invitation(text,public.company_role)','execute'),'usuarios autenticados pueden solicitar invitaciones sujetas a validación RPC');
select ok(not has_function_privilege('anon','public.create_company_invitation(text,public.company_role)','execute'),'anon no puede crear invitaciones');
select ok(not has_table_privilege('authenticated','public.company_invitations','update'),'el cliente no puede cambiar estados directamente');
select ok(not has_table_privilege('authenticated','public.company_membership_events','delete'),'el historial de membresías no se puede borrar');
select ok(not has_table_privilege('anon','public.company_invitations','select'),'anon no puede leer invitaciones');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.create_company_invitation('new-admin@test.invalid','admin')$$,'propietario puede invitar administradores');
select set_config('test.admin_invite',(select id::text from public.company_invitations where email='new-admin@test.invalid'),true);
select is((select status::text from public.company_invitations where id=current_setting('test.admin_invite')::uuid),'pending','la invitación queda pendiente');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select lives_ok($$select public.create_company_invitation('new-courier@test.invalid','courier')$$,'un administrador puede invitar domiciliarios con permisos equivalentes');
select set_config('test.courier_invite',(select id::text from public.company_invitations where email='new-courier@test.invalid'),true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.create_company_invitation('not-allowed@test.invalid','admin')$$,'42501',null,'una persona natural no puede invitar');
select ok((select count(*)=0 from public.company_invitations where company_id='92000000-0000-0000-0000-000000000002'),'otra empresa no ve invitaciones ajenas');
select throws_ok($$select public.create_company_with_owner('No autorizada',null,'91000000-0000-0000-0000-000000000003')$$,'42501',null,'una sesión autenticada no puede crear empresas');

reset role;
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('91000000-0000-0000-0000-000000000007','authenticated','authenticated','new-admin@test.invalid','',now(),'{}','{"display_name":"Invited Admin"}',now(),now()),
 ('91000000-0000-0000-0000-000000000008','authenticated','authenticated','new-courier@test.invalid','',now(),'{}','{"display_name":"Invited Courier"}',now(),now());
select ok(not (select is_active from public.profiles where id='91000000-0000-0000-0000-000000000007'),'el perfil de una invitación nueva queda inactivo hasta aceptar');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','91000000-0000-0000-0000-000000000007','authentication_method','invite','claims',jsonb_build_object('sub','91000000-0000-0000-0000-000000000007'))) ? 'claims','el enlace de invitación permite una sesión limitada para aceptar');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','91000000-0000-0000-0000-000000000007','authentication_method','password','claims',jsonb_build_object('sub','91000000-0000-0000-0000-000000000007'))) ? 'error','la cuenta nueva no inicia sesión normal antes de aceptar');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','91000000-0000-0000-0000-000000000008','authentication_method','magiclink','claims',jsonb_build_object('sub','91000000-0000-0000-0000-000000000008'))) ? 'claims','un enlace de reenvío solo habilita aceptación con invitación vigente');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
select throws_ok($$select public.accept_my_company_invitation()$$,'42501',null,'una identidad con otro correo no puede aceptar');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000007","role":"authenticated"}',true);
select lives_ok($$select public.accept_my_company_invitation()$$,'la cuenta del correo invitado puede aceptar');
select is((select account_type::text from public.profiles where id='91000000-0000-0000-0000-000000000007'),'business','aceptar cambia el perfil a empresarial');
select ok((select is_active from public.profiles where id='91000000-0000-0000-0000-000000000007'),'aceptar activa el perfil');
select is((select role::text from public.company_memberships where user_id='91000000-0000-0000-0000-000000000007'),'admin','la membresía usa el rol guardado en la invitación');
select is((select company_id::text from public.company_memberships where user_id='91000000-0000-0000-0000-000000000007'),'92000000-0000-0000-0000-000000000001','la invitación vincula la empresa correcta');
select is((select count(*)::integer from public.company_invitation_events where invitation_id=current_setting('test.admin_invite')::uuid and event_type='accepted'),1,'la aceptación queda auditada');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.create_company_invitation('new-admin@test.invalid','courier')$$,'P0001',null,'la cuenta ya vinculada no puede recibir otra membresía');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000008","role":"authenticated"}',true);
select lives_ok($$select public.accept_my_company_invitation()$$,'el domiciliario invitado puede aceptar');
select is((select role::text from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008'),'courier','se crea la membresía domiciliario');
select ok(exists(select 1 from public.courier_details d join public.company_memberships m on m.id=d.membership_id where m.user_id='91000000-0000-0000-0000-000000000008'),'la aceptación prepara sus datos de domiciliario');
select is((select state::text from public.courier_activity a join public.company_memberships m on m.id=a.membership_id where m.user_id='91000000-0000-0000-0000-000000000008' order by changed_at desc limit 1),'unavailable','el domiciliario inicia no disponible');

reset role;
insert into public.business_orders(id,company_id,customer_name,customer_phone,address,city,description,created_by,updated_by)
values ('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','Cliente','3000000000','Calle 1','Bogotá','Pedido conservado','91000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001');
insert into public.business_order_assignments(company_id,order_id,courier_membership_id,assigned_by)
select '92000000-0000-0000-0000-000000000001','94000000-0000-0000-0000-000000000001',id,'91000000-0000-0000-0000-000000000001' from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is(public.deactivate_courier((select id from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008')),1,'desactivar cierra la asignación vigente');
select ok(not (select is_active from public.profiles where id='91000000-0000-0000-0000-000000000008'),'desactivar bloquea el perfil');
select is((select display_name from public.profiles where id='91000000-0000-0000-0000-000000000008'),'Invited Courier','administración puede identificar miembros inactivos de su empresa');
select ok(not (select is_active from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008'),'desactivar la membresía bloquea el acceso');
select ok((select ended_at is not null from public.business_order_assignments where order_id='94000000-0000-0000-0000-000000000001'),'se conserva cerrada la asignación anterior');
select ok(exists(select 1 from public.business_order_events where order_id='94000000-0000-0000-0000-000000000001' and event_type='unassigned'),'la desactivación registra la desasignación');
select ok(exists(select 1 from public.company_membership_events where membership_id=(select id from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008') and event_type='deactivated'),'la desactivación queda auditada');
select is((select count(*)::integer from public.business_orders where id='94000000-0000-0000-0000-000000000001'),1,'el pedido no se borra');
select ok(not public.can_admin_read_company_profile('91000000-0000-0000-0000-000000000004'),'la función de perfiles no permite leer otra empresa');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select is((select count(*)::integer from public.profiles where id='91000000-0000-0000-0000-000000000008'),0,'la otra empresa no ve el perfil desactivado');
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.activate_company_member((select id from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008'))$$,'el administrador puede reactivar la membresía');
select ok((select is_active from public.profiles where id='91000000-0000-0000-0000-000000000008'),'reactivar habilita el perfil');
select ok((select is_active from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008'),'reactivar habilita la membresía');
select is((select count(*)::integer from public.company_membership_events where membership_id=(select id from public.company_memberships where user_id='91000000-0000-0000-0000-000000000008')),3,'se conserva el historial aceptar, desactivar y activar');

reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.create_company_invitation('expired-user@test.invalid','courier')$$,'se crea una invitación para probar expiración');
reset role;
update public.company_invitations set expires_at=now()-interval '1 second' where email='expired-user@test.invalid';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000006","role":"authenticated"}',true);
select throws_ok($$select public.accept_my_company_invitation()$$,'42501',null,'una invitación vencida se rechaza');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select ok((select expires_at <= now() from public.company_invitations where email='expired-user@test.invalid'),'la invitación con fecha pasada se reconoce vencida');

select * from finish();
rollback;
