begin;
create extension if not exists pgtap with schema extensions;
select plan(112);

-- Datos ficticios insertados como propietario de la base de pruebas. Nunca se
-- usan usuarios ni datos de producción. El rollback final elimina el fixture.
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('10000000-0000-0000-0000-000000000001','authenticated','authenticated','natural-a@test.invalid','',now(),'{}','{"display_name":"Natural A"}',now(),now()),
 ('10000000-0000-0000-0000-000000000002','authenticated','authenticated','natural-b@test.invalid','',now(),'{}','{"display_name":"Natural B"}',now(),now()),
 ('10000000-0000-0000-0000-000000000003','authenticated','authenticated','owner-a@test.invalid','',now(),'{}','{"display_name":"Owner A"}',now(),now()),
 ('10000000-0000-0000-0000-000000000004','authenticated','authenticated','admin-a@test.invalid','',now(),'{}','{"display_name":"Admin A"}',now(),now()),
 ('10000000-0000-0000-0000-000000000005','authenticated','authenticated','courier-a@test.invalid','',now(),'{}','{"display_name":"Courier A"}',now(),now()),
 ('10000000-0000-0000-0000-000000000006','authenticated','authenticated','courier-off@test.invalid','',now(),'{}','{"display_name":"Courier Off"}',now(),now()),
 ('10000000-0000-0000-0000-000000000007','authenticated','authenticated','owner-b@test.invalid','',now(),'{}','{"display_name":"Owner B"}',now(),now()),
 ('10000000-0000-0000-0000-000000000008','authenticated','authenticated','courier-b@test.invalid','',now(),'{}','{"display_name":"Courier B"}',now(),now()),
 ('10000000-0000-0000-0000-000000000009','authenticated','authenticated','business-no-company@test.invalid','',now(),'{}','{"display_name":"Business no company"}',now(),now()),
 ('10000000-0000-0000-0000-000000000010','authenticated','authenticated','courier-a2@test.invalid','',now(),'{}','{"display_name":"Courier A2"}',now(),now());

update public.profiles set account_type='business'
where id in ('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000010');

insert into public.companies(id,name,created_by) values
 ('20000000-0000-0000-0000-000000000001','Empresa A','10000000-0000-0000-0000-000000000003'),
 ('20000000-0000-0000-0000-000000000002','Empresa B','10000000-0000-0000-0000-000000000007');
insert into public.company_memberships(id,company_id,user_id,role,created_by) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','owner','10000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','admin','10000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','courier','10000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000006','courier','10000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000007','owner','10000000-0000-0000-0000-000000000007'),
 ('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000008','courier','10000000-0000-0000-0000-000000000007'),
 ('30000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000010','courier','10000000-0000-0000-0000-000000000003');
insert into public.courier_details(company_id,membership_id) values
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003'),
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000004'),
 ('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000006'),
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000007');

insert into public.business_orders(id,company_id,customer_name,customer_phone,address,city,description,created_by,updated_by)
values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Cliente 1','3001111111','Calle 1','Bogotá','Pedido 1','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Cliente 2','3002222222','Calle 2','Bogotá','Pedido 2','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','Cliente 3','3003333333','Calle 3','Bogotá','Pedido 3','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000002','Cliente 4','3004444444','Calle 4','Cali','Pedido 4','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000007');
insert into public.business_orders(id,company_id,customer_name,customer_phone,address,city,description,status,cancelled_at,created_by,updated_by)
values
 ('40000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001','Estado picked up','3005550005','Calle 5','Bogota','Fixture picked up','picked_up',null,'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000001','Estado in transit','3005550006','Calle 6','Bogota','Fixture in transit','in_transit',null,'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000001','Estado delivered','3005550007','Calle 7','Bogota','Fixture delivered','delivered',null,'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000008','20000000-0000-0000-0000-000000000001','Estado not delivered','3005550008','Calle 8','Bogota','Fixture not delivered','not_delivered',null,'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('40000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000001','Estado cancelled','3005550009','Calle 9','Bogota','Fixture cancelled','cancelled',now(),'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004');
insert into public.business_order_assignments(id,company_id,order_id,courier_membership_id,assigned_by) values
 ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000007'),
 ('50000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004'),
 ('50000000-0000-0000-0000-000000000008','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004');
insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,new_status) values
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','assigned','pending'),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','assigned','pending'),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000004','assigned',null),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000004','assigned',null),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000004','assigned',null),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000004','assigned',null),
 ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000004','assigned',null);
insert into public.personal_orders(id,customer_user_id,customer_name,customer_phone,address,city,description,status,cancelled_at)
values
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Natural A','3005555555','Carrera 1','Bogotá','Personal pendiente','pending',null),
 ('60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Natural A','3005555555','Carrera 2','Bogotá','Personal cancelado','cancelled',now()),
 ('60000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','Natural B','3006666666','Carrera 3','Cali','Personal B','pending',null);
insert into public.personal_order_events(order_id,actor_user_id,event_type,new_status) values
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','created','pending'),
 ('60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','cancelled','cancelled');

-- Constraints de integridad comprobadas antes de asumir el rol authenticated.
select throws_ok($$insert into public.business_order_assignments(company_id,order_id,courier_membership_id,assigned_by) values ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004')$$,'23505',null,'no admite dos asignaciones activas');
select throws_ok($$insert into public.business_orders(company_id,customer_name,customer_phone,address,city,description,created_by,updated_by) values ('20000000-0000-0000-0000-000000000001','Sin teléfono','','Calle','Bogotá','Descripción','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004')$$,'23514',null,'rechaza teléfono vacío');
select throws_ok($$insert into public.personal_orders(customer_user_id,customer_name,customer_phone,address,city,description) values ('10000000-0000-0000-0000-000000000001','Sin teléfono','','Calle','Bogotá','Descripción')$$,'23514',null,'rechaza teléfono vacío en pedidos personales');
select throws_ok($$insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,new_status,reason,note) values ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','status_changed','not_delivered','other',null)$$,'23514',null,'motivo otro exige nota');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000001','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000001'))) ? 'claims','Auth Hook permite perfil activo');
select is(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000001','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000001','app_metadata','{}'::jsonb)))->'claims'->'app_metadata'->'logistica',
  jsonb_build_object('profile_id','10000000-0000-0000-0000-000000000001'::uuid,'account_type','natural_person','role','personal','company_id',null),'claims personales reflejan el perfil sin empresa');
select is(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000003','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000003')))->'claims'->'app_metadata'->'logistica'->>'role','owner','claim refleja rol de propietario');
select is(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000004','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000004')))->'claims'->'app_metadata'->'logistica'->>'role','admin','claim refleja rol de administrador');
select is(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000005','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000005')))->'claims'->'app_metadata'->'logistica',
  jsonb_build_object('profile_id','10000000-0000-0000-0000-000000000005'::uuid,'account_type','business','role','courier','company_id','20000000-0000-0000-0000-000000000001'::uuid),'claims de domiciliario incluyen empresa válida');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','90000000-0000-0000-0000-000000000001','claims',jsonb_build_object('sub','90000000-0000-0000-0000-000000000001'))) ? 'error','Auth Hook rechaza perfil inexistente');
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000009','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000009'))) ? 'error','Auth Hook rechaza cuenta empresarial sin membresía');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from public.personal_orders),2,'persona natural solo consulta sus pedidos');
select is((select count(*)::integer from public.personal_order_events),2,'persona natural solo consulta el historial de sus pedidos');
select is((select count(*)::integer from public.business_orders),0,'persona natural no consulta pedidos empresariales');
select throws_ok($$update public.personal_order_events set details='{}'::jsonb where order_id='60000000-0000-0000-0000-000000000001'$$,'42501',null,'historial personal no se modifica');
select throws_ok($$delete from public.personal_order_events where order_id='60000000-0000-0000-0000-000000000001'$$,'42501',null,'historial personal no se elimina');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select is((select count(*)::integer from public.business_orders),8,'administrador consulta pedidos de su empresa');
select is((select count(*)::integer from public.business_orders where company_id='20000000-0000-0000-0000-000000000002'),0,'administrador no consulta otra empresa');
select is((select count(*)::integer from public.personal_orders),0,'administrador no consulta pedidos personales');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000006')$$,'42501',null,'administrador no opera sobre otra empresa');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000006')$$,'P0001',null,'pedido no se asigna a domiciliario de otra empresa');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza asignacion en picked_up');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza asignacion en in_transit');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza asignacion en delivered');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000008','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza asignacion en not_delivered');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000009','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza asignacion en cancelled');
select throws_ok($$update public.business_order_assignments set ended_at=now(),ended_by=auth.uid(),end_reason='reassigned' where order_id='40000000-0000-0000-0000-000000000005'$$,'42501',null,'administración no puede desasignar directamente fuera de la RPC autorizada');
select throws_ok($$select public.reassign_courier('40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza reasignacion en picked_up');
select throws_ok($$select public.reassign_courier('40000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza reasignacion en in_transit');
select throws_ok($$select public.reassign_courier('40000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza reasignacion en delivered');
select throws_ok($$select public.reassign_courier('40000000-0000-0000-0000-000000000008','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza reasignacion en not_delivered');
select throws_ok($$select public.reassign_courier('40000000-0000-0000-0000-000000000009','30000000-0000-0000-0000-000000000007')$$,'P0001',null,'rechaza reasignacion en cancelled');
select is((select count(*)::integer from public.business_order_assignments where order_id in ('40000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000007','40000000-0000-0000-0000-000000000008','40000000-0000-0000-0000-000000000009') and courier_membership_id='30000000-0000-0000-0000-000000000003' and ended_at is null),5,'rechazos conservan las cinco asignaciones originales');
select is((select count(*)::integer from public.business_order_events where order_id in ('40000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000007','40000000-0000-0000-0000-000000000008','40000000-0000-0000-0000-000000000009') and event_type in ('unassigned','reassigned')),0,'rechazos no alteran el historial de asignacion');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
select is((select count(*)::integer from public.business_orders),6,'domiciliario consulta solo los pedidos asignados a él');
select throws_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000001','not_delivered','customer_absent',null)$$,'P0001',null,'no permite no entregado desde pending');
select is((select status::text from public.business_orders where id='40000000-0000-0000-0000-000000000001'),'pending','el pedido sigue pending tras rechazar la no entrega');
select lives_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000001','picked_up',null,null)$$,'domiciliario puede recoger el pedido antes de intentar la no entrega');
select lives_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000001','not_delivered','customer_absent',null)$$,'permite no entrega desde picked_up con motivo valido');
select is((select status::text from public.business_orders where id='40000000-0000-0000-0000-000000000001'),'not_delivered','el pedido queda en estado final no entregado');
select is((select count(*)::integer from public.business_order_events where order_id='40000000-0000-0000-0000-000000000001' and new_status='not_delivered' and reason='customer_absent' and note is null),1,'el motivo cliente ausente queda en auditoria');
select throws_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000008','delivered',null,null)$$,'P0001',null,'no permite avanzar desde not_delivered a delivered');
select is((select status::text from public.business_orders where id='40000000-0000-0000-0000-000000000008'),'not_delivered','el pedido terminal permanece no entregado');
select throws_ok($$update public.business_orders set status='delivered' where id='40000000-0000-0000-0000-000000000001'$$,'42501',null,'domiciliario no puede actualizar directamente el pedido');
select throws_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000003','picked_up',null,null)$$,'42501',null,'domiciliario no modifica pedido no asignado');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select throws_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000001','picked_up',null,null)$$,'42501',null,'administración no suplanta actualización de estado del domiciliario');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000005","role":"authenticated"}',true);

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$update public.profiles set account_type='business' where id=auth.uid()$$,'42501',null,'usuario no puede cambiar su tipo o rol');
select throws_ok($$select public.edit_personal_order('60000000-0000-0000-0000-000000000002','Nombre','3005555555','Calle',null,'Bogotá',null,'Editar',0,'cash','pending')$$,'42501',null,'no edita pedido personal cerrado');
select throws_ok($$select public.cancel_personal_order('60000000-0000-0000-0000-000000000002')$$,'42501',null,'no cancela de nuevo pedido personal cerrado');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select is(public.deactivate_courier('30000000-0000-0000-0000-000000000004'),1,'desactivación cierra su asignación activa');
select ok((select count(*)=0 from public.business_order_assignments where order_id='40000000-0000-0000-0000-000000000002' and ended_at is null)
  and exists(select 1 from public.business_orders where id='40000000-0000-0000-0000-000000000002')
  and exists(select 1 from public.business_order_events where order_id='40000000-0000-0000-0000-000000000002' and event_type='unassigned'),
  'desactivación conserva pedido e historial y lo deja sin asignación');
select throws_ok($$select public.assign_courier('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000004')$$,'P0001',null,'domiciliario desactivado no recibe asignaciones');

reset role;
update public.companies set status='suspended' where id='20000000-0000-0000-0000-000000000002';
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000007','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000007'))) ? 'error','Auth Hook rechaza empresa suspendida');
update public.profiles set is_active=false where id='10000000-0000-0000-0000-000000000006';
select ok(public.reject_inactive_auth_user(jsonb_build_object('user_id','10000000-0000-0000-0000-000000000006','claims',jsonb_build_object('sub','10000000-0000-0000-0000-000000000006'))) ? 'error','Auth Hook rechaza perfil desactivado');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000006","role":"authenticated"}',true);
select is((select count(*)::integer from public.business_orders),0,'domiciliario desactivado no consulta pedidos');
select is((select count(*)::integer from public.business_order_events),0,'domiciliario desactivado no consulta historial');
select throws_ok($$select public.set_business_order_status('40000000-0000-0000-0000-000000000002','picked_up',null,null)$$,'42501',null,'domiciliario desactivado no puede actualizar estados');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select throws_ok($$update public.business_order_events set note='alterado' where order_id='40000000-0000-0000-0000-000000000001'$$,'42501',null,'evento empresarial no se modifica');
select throws_ok($$delete from public.business_order_events where order_id='40000000-0000-0000-0000-000000000001'$$,'42501',null,'evento empresarial no se elimina');

-- Ejecución real de operaciones de pedidos desde las identidades de prueba.
select lives_ok($$select public.create_business_order('20000000-0000-0000-0000-000000000001','Cliente nuevo','3007777777','Calle Nueva','Centro','Bogotá',null,'Compra de prueba',0,'not_applicable','not_applicable')$$,'administrador crea un pedido empresarial');
select set_config('test.business_order', (select id::text from public.business_orders where customer_name='Cliente nuevo' order by created_at desc limit 1), true);
select is((select count(*)::integer from public.business_orders where id=current_setting('test.business_order')::uuid and company_id='20000000-0000-0000-0000-000000000001'),1,'el pedido empresarial queda dentro de la empresa correcta');
select is((select count(*)::integer from public.business_order_events where order_id=current_setting('test.business_order')::uuid and event_type='created' and new_status='pending'),1,'la creación empresarial genera evento inicial');
select throws_ok($$select public.create_personal_order('Cliente','3007777777','Calle','Centro','Bogotá',null,'Pedido indebido',0,'cash','pending')$$,'P0001',null,'administrador no crea pedidos personales ajenos');
select lives_ok($$select public.edit_business_order(current_setting('test.business_order')::uuid,'Cliente editado','3007777777','Calle Nueva','Centro','Bogotá',null,'Compra actualizada',0,'not_applicable','not_applicable')$$,'administrador edita un pedido empresarial abierto');
select ok(exists(select 1 from public.business_order_events where order_id=current_setting('test.business_order')::uuid and event_type='edited' and details ? 'before' and details ? 'after'),'edición empresarial conserva snapshots de auditoría');
select lives_ok($$select public.assign_courier(current_setting('test.business_order')::uuid,'30000000-0000-0000-0000-000000000003')$$,'administrador asigna un domiciliario activo de su empresa');
select is((select count(*)::integer from public.business_order_assignments where order_id=current_setting('test.business_order')::uuid and courier_membership_id='30000000-0000-0000-0000-000000000003' and ended_at is null),1,'la asignación activa corresponde al domiciliario elegido');
select is((select count(*)::integer from public.business_order_events where order_id=current_setting('test.business_order')::uuid and event_type='assigned'),1,'la asignación queda auditada');
select lives_ok($$select public.reassign_courier(current_setting('test.business_order')::uuid,'30000000-0000-0000-0000-000000000007')$$,'administrador reasigna un pedido pendiente');
select is((select count(*)::integer from public.business_order_assignments where order_id=current_setting('test.business_order')::uuid and courier_membership_id='30000000-0000-0000-0000-000000000003' and ended_at is not null and end_reason='reassigned'),1,'la asignacion anterior queda cerrada con motivo de reasignacion');
select is((select count(*)::integer from public.business_order_assignments where order_id=current_setting('test.business_order')::uuid and courier_membership_id='30000000-0000-0000-0000-000000000007' and ended_at is null),1,'la nueva asignacion pendiente queda activa');
select ok(exists(select 1 from public.business_order_events where order_id=current_setting('test.business_order')::uuid and event_type='unassigned') and exists(select 1 from public.business_order_events where order_id=current_setting('test.business_order')::uuid and event_type='reassigned'),'la reasignacion conserva los eventos de auditoria');
select is((select status::text from public.business_orders where id=current_setting('test.business_order')::uuid),'pending','reasignar no cambia el estado del pedido');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000010","role":"authenticated"}',true);
select throws_ok($$select public.reassign_courier(current_setting('test.business_order')::uuid,'30000000-0000-0000-0000-000000000003')$$,'42501',null,'domiciliario no puede reasignar pedidos desde su rol');
select throws_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'cancelled',null,null)$$,'42501',null,'domiciliario no cancela pedidos desde su rol');
select lives_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'picked_up',null,null)$$,'domiciliario asignado puede recoger su pedido');
select throws_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'delivered',null,null)$$,'P0001',null,'rechaza saltar de recogido a entregado');
select throws_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'not_delivered',null,null)$$,'P0001',null,'exige motivo para no entregado');
select throws_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'not_delivered','other',null)$$,'P0001',null,'exige observación para el motivo otro');
select throws_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'not_delivered','other','   ')$$,'P0001',null,'rechaza observacion en blanco para el motivo otro');
select lives_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'in_transit',null,null)$$,'domiciliario puede iniciar el trayecto después de recoger');
select lives_ok($$select public.set_business_order_status(current_setting('test.business_order')::uuid,'not_delivered','other','El cliente no estaba disponible')$$,'domiciliario registra no entregado con otro motivo y observación');
select is((select status::text from public.business_orders where id=current_setting('test.business_order')::uuid),'not_delivered','el nuevo estado queda guardado');
select is((select count(*)::integer from public.business_order_assignments where order_id=current_setting('test.business_order')::uuid and ended_at is not null and end_reason='not_delivered'),1,'la asignación se cierra al terminar sin entrega');
select is((select count(*)::integer from public.business_order_events where order_id=current_setting('test.business_order')::uuid and new_status='not_delivered' and reason='other' and note='El cliente no estaba disponible'),1,'motivo y observación quedan en el historial');
select is((select courier_membership_id::text from public.business_order_assignments where order_id=current_setting('test.business_order')::uuid and end_reason='not_delivered'),'30000000-0000-0000-0000-000000000007','la asignación conserva la membresía del domiciliario responsable');
select is((select actor_user_id::text from public.business_order_events where order_id=current_setting('test.business_order')::uuid and new_status='not_delivered'),'10000000-0000-0000-0000-000000000010','el evento de no entrega conserva al domiciliario que registró el resultado');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select lives_ok($$select public.create_business_order('20000000-0000-0000-0000-000000000001','Pedido entregado de prueba','3007777777','Calle 4',null,'Bogotá',null,'Prueba de trazabilidad de entrega',0,'not_applicable','not_applicable')$$,'administrador crea un pedido para probar trazabilidad de entrega');
select set_config('test.delivered_order',(select id::text from public.business_orders where customer_name='Pedido entregado de prueba' order by created_at desc limit 1),true);
select lives_ok($$select public.assign_courier(current_setting('test.delivered_order')::uuid,'30000000-0000-0000-0000-000000000007')$$,'administrador asigna el pedido de entrega al domiciliario activo');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000010","role":"authenticated"}',true);
select lives_ok($$select public.set_business_order_status(current_setting('test.delivered_order')::uuid,'picked_up',null,null)$$,'domiciliario recoge el pedido de prueba');
select lives_ok($$select public.set_business_order_status(current_setting('test.delivered_order')::uuid,'in_transit',null,null)$$,'domiciliario inicia el trayecto del pedido de prueba');
select lives_ok($$select public.set_business_order_status(current_setting('test.delivered_order')::uuid,'delivered',null,null)$$,'domiciliario entrega el pedido de prueba');
select is((select courier_membership_id::text from public.business_order_assignments where order_id=current_setting('test.delivered_order')::uuid and end_reason='delivered'),'30000000-0000-0000-0000-000000000007','la asignación conserva la membresía del domiciliario responsable de la entrega');
select is((select actor_user_id::text from public.business_order_events where order_id=current_setting('test.delivered_order')::uuid and new_status='delivered'),'10000000-0000-0000-0000-000000000010','el evento de entrega conserva al domiciliario que registró el resultado');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select lives_ok($$select public.create_business_order('20000000-0000-0000-0000-000000000001','Pedido para cancelar','3007777777','Calle 3',null,'Bogotá',null,'Cancelar en prueba',0,'not_applicable','not_applicable')$$,'administrador puede crear otro pedido para cancelación');
select set_config('test.cancel_order', (select id::text from public.business_orders where customer_name='Pedido para cancelar' order by created_at desc limit 1), true);
select lives_ok($$select public.assign_courier(current_setting('test.cancel_order')::uuid,'30000000-0000-0000-0000-000000000003')$$,'pedido abierto se asigna antes de cancelarlo');
select lives_ok($$select public.cancel_business_order(current_setting('test.cancel_order')::uuid,'Cancelado a solicitud del cliente')$$,'administrador cancela un pedido abierto');
select is((select status::text from public.business_orders where id=current_setting('test.cancel_order')::uuid),'cancelled','cancelación conserva el pedido con estado cancelado');
select is((select count(*)::integer from public.business_order_assignments where order_id=current_setting('test.cancel_order')::uuid and ended_at is not null and end_reason='cancelled'),1,'cancelar cierra la asignación activa');
select is((select count(*)::integer from public.business_order_events where order_id=current_setting('test.cancel_order')::uuid and event_type='cancelled' and note='Cancelado a solicitud del cliente'),1,'cancelación queda auditada con nota');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select lives_ok($$select public.create_business_order('20000000-0000-0000-0000-000000000001','Pedido del propietario','3007777777','Calle 4',null,'Bogotá',null,'Prueba propietario',0,'not_applicable','not_applicable')$$,'propietario puede crear pedidos para su empresa');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.create_personal_order('Persona A','3008888888','Carrera 8','Norte','Bogotá',null,'Pedido personal nuevo',0,'cash','pending')$$,'persona natural crea pedido personal');
select set_config('test.personal_order', (select id::text from public.personal_orders where description='Pedido personal nuevo' order by created_at desc limit 1), true);
select is((select count(*)::integer from public.personal_orders where id=current_setting('test.personal_order')::uuid and customer_user_id=auth.uid()),1,'el pedido personal pertenece a su creador');
select ok(exists(select 1 from public.personal_order_events where order_id=current_setting('test.personal_order')::uuid and event_type='created'),'la creación personal genera historial');
select lives_ok($$select public.edit_personal_order(current_setting('test.personal_order')::uuid,'Persona A editada','3008888888','Carrera 9','Norte','Bogotá',null,'Pedido personal editado',0,'cash','pending')$$,'persona natural edita su pedido pendiente');
select ok(exists(select 1 from public.personal_order_events where order_id=current_setting('test.personal_order')::uuid and event_type='edited' and details ? 'before' and details ? 'after'),'la edición conserva snapshots anterior y nuevo');
select lives_ok($$select public.cancel_personal_order(current_setting('test.personal_order')::uuid)$$,'persona natural cancela su pedido pendiente');
select is((select status::text from public.personal_orders where id=current_setting('test.personal_order')::uuid),'cancelled','el pedido cancelado se conserva');
select throws_ok($$select public.edit_personal_order(current_setting('test.personal_order')::uuid,'Persona A','3008888888','Carrera','Norte','Bogotá',null,'No debe editar',0,'cash','pending')$$,'42501',null,'no se edita un pedido personal cancelado');
select throws_ok($$select public.create_business_order('20000000-0000-0000-0000-000000000001','No permitido','3008888888','Calle','Norte','Bogotá',null,'Pedido indebido',0,'not_applicable','not_applicable')$$,'42501',null,'persona natural no crea pedidos empresariales');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.personal_orders where id=current_setting('test.personal_order')::uuid),0,'otra persona no consulta el pedido privado');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
select throws_ok($$select public.create_personal_order('Courier','3008888888','Calle','Norte','Bogotá',null,'No permitido',0,'cash','pending')$$,'P0001',null,'domiciliario no crea pedidos personales');

select * from finish();
rollback;
