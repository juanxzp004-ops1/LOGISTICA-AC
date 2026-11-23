begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Invariantes verificables sin credenciales ni servicios externos.
select has_table('public'::name,'profiles'::name);
select has_table('public'::name,'companies'::name);
select has_table('public'::name,'company_memberships'::name);
select has_table('public'::name,'business_orders'::name);
select has_table('public'::name,'business_order_assignments'::name);
select has_table('public'::name,'business_order_events'::name);
select has_table('public'::name,'personal_orders'::name);
select has_table('public'::name,'personal_order_events'::name);
select has_column('public'::name,'business_orders'::name,'customer_phone'::name,'business_orders tiene teléfono de cliente');
select col_not_null('public'::name,'business_orders'::name,'customer_phone'::name);
select col_not_null('public'::name,'personal_orders'::name,'customer_phone'::name);
select has_index('public'::name,'business_order_assignments'::name,'one_active_assignment_per_order_idx'::name);
select has_trigger('public'::name,'business_order_events'::name,'business_events_immutable'::name);
select has_trigger('public'::name,'personal_order_events'::name,'personal_events_immutable'::name);
select ok((select relrowsecurity from pg_class where oid='public.personal_orders'::regclass), 'RLS activo en pedidos personales');
select ok(to_regprocedure('public.reject_inactive_auth_user(jsonb)') is not null, 'Auth Hook para cuentas inactivas existe');
select ok(has_function_privilege('supabase_auth_admin','public.reject_inactive_auth_user(jsonb)','execute'), 'Auth Hook solo invocable por Auth Admin');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='personal_orders' and policyname='personal_orders_owner_read'), 'RLS de pedidos personales está definida');

select * from finish();
rollback;
