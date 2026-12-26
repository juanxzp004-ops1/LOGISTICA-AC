-- Esquema de planes free/basic/pro con límites y enforcement.
begin;

-- 1) Permitir el plan 'basic'.
alter table public.company_subscriptions drop constraint if exists company_subscriptions_plan_code_check;
alter table public.company_subscriptions add constraint company_subscriptions_plan_code_check check (plan_code in ('free', 'basic', 'pro'));

-- 2) Límites por plan (null = ilimitado).
alter table public.company_subscriptions add column if not exists max_orders_per_month int;
alter table public.company_subscriptions add column if not exists max_admins int not null default 1;
alter table public.company_subscriptions add column if not exists max_couriers int not null default 1;

-- 3) 'trialing' cuenta como plan activo (los periodos de prueba dan features).
create or replace function public.has_company_feature(p_company_id uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.companies c
    join public.company_subscriptions s on s.company_id = c.id
    where c.id = p_company_id
      and c.status = 'active'
      and s.status in ('trialing', 'active')
      and s.current_period_end is not null
      and s.current_period_end > now()
      and case p_feature
            when 'live_tracking' then s.live_tracking
            when 'plus_notifications' then s.plus_notifications
            when 'recipient_tracking_link' then s.recipient_tracking_link
            else false
          end
  );
$$;

create or replace function public.has_active_subscription(p_company_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.companies c
    join public.company_subscriptions s on s.company_id = c.id
    where c.id = p_company_id
      and c.status = 'active'
      and s.status in ('trialing', 'active')
      and s.current_period_end is not null
      and s.current_period_end > now()
  );
$$;

-- 4) Límite efectivo del plan (defaults de free si no hay suscripción).
create or replace function public.company_plan_limit(p_company uuid, p_limit text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare v_plan text;
begin
  select plan_code into v_plan from public.company_subscriptions where company_id = p_company;
  v_plan := coalesce(v_plan, 'free');
  if p_limit = 'orders' then
    return case v_plan when 'free' then 60 when 'basic' then 100 else null end;
  elsif p_limit = 'admins' then
    return case v_plan when 'free' then 1 when 'basic' then 2 else 10 end;
  elsif p_limit = 'couriers' then
    return case v_plan when 'free' then 1 when 'basic' then 3 else 10 end;
  end if;
  return null;
end;
$$;

-- 5) Enforcement en invitación de admin/domiciliario.
create or replace function public.create_company_invitation(p_email text, p_role public.company_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_company uuid; v_email text; v_existing uuid; v_id uuid; v_limit int; v_count int;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if length(v_email) not between 6 and 254 or position('@' in v_email) < 2 or v_email ~ '\s' then raise exception 'Correo no válido'; end if;
  if p_role not in ('admin', 'courier') then raise exception 'Solo se pueden invitar administradores o domiciliarios' using errcode = '42501'; end if;
  select m.company_id into v_company from public.company_memberships m join public.companies c on c.id = m.company_id
   where m.user_id = v_actor and m.is_active and m.role in ('owner', 'admin') and c.status = 'active';
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;

  if p_role = 'admin' then
    v_limit := public.company_plan_limit(v_company, 'admins');
    select count(*) into v_count from public.company_memberships where company_id = v_company and role = 'admin' and is_active;
    if v_count >= v_limit then raise exception 'LIMIT_REACHED: alcanzaste el límite de administradores de tu plan' using errcode = 'P0001'; end if;
  elsif p_role = 'courier' then
    v_limit := public.company_plan_limit(v_company, 'couriers');
    select count(*) into v_count from public.company_memberships where company_id = v_company and role = 'courier' and is_active;
    if v_count >= v_limit then raise exception 'LIMIT_REACHED: alcanzaste el límite de domiciliarios de tu plan' using errcode = 'P0001'; end if;
  end if;

  update public.company_invitations set status = 'expired'
   where status = 'pending' and expires_at <= now();
  if exists (select 1 from public.company_invitations where email = v_email and status = 'pending') then raise exception 'Ya existe una invitación pendiente para ese correo'; end if;
  select u.id into v_existing from auth.users u where lower(u.email) = v_email limit 1;
  if v_existing is not null then
    if exists (select 1 from public.company_memberships m where m.user_id = v_existing) then raise exception 'La cuenta ya pertenece a una empresa; usa la opción de reactivación si corresponde'; end if;
    if exists (select 1 from public.personal_orders o where o.customer_user_id = v_existing) then raise exception 'La cuenta ya tiene pedidos personales y no se puede convertir'; end if;
  end if;
  insert into public.company_invitations(company_id, email, role, invited_by)
  values (v_company, v_email, p_role, v_actor) returning id into v_id;
  insert into public.company_invitation_events(invitation_id, actor_user_id, event_type) values (v_id, v_actor, 'created');
  return v_id;
end; $$;

-- 6) Enforcement en creación de pedidos (límite mensual).
create or replace function public.create_business_order(p_company uuid,p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_city text,p_instructions text,p_description text,p_amount numeric,p_method public.payment_method,p_payment public.payment_status)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_limit int; v_count int;
begin
  if not public.is_company_admin(p_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  v_limit := public.company_plan_limit(p_company, 'orders');
  if v_limit is not null then
    select count(*) into v_count from public.business_orders where company_id = p_company and created_at >= date_trunc('month', now());
    if v_count >= v_limit then raise exception 'LIMIT_REACHED: alcanzaste el límite mensual de pedidos de tu plan' using errcode='P0001'; end if;
  end if;
  insert into public.business_orders(company_id,customer_name,customer_phone,address,neighborhood,city,delivery_instructions,description,amount_to_collect,payment_method,payment_status,created_by,updated_by)
  values(p_company,trim(p_customer_name),trim(p_customer_phone),trim(p_address),nullif(trim(p_neighborhood),''),trim(p_city),p_instructions,trim(p_description),p_amount,p_method,p_payment,auth.uid(),auth.uid()) returning id into v_id;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,new_status) values(p_company,v_id,auth.uid(),'created','pending');
  return v_id;
end; $$;

-- 7) Superadmin: inyectar plan (y opcionalmente extender días).
create or replace function public.superadmin_set_plan(p_company uuid, p_plan_code text, p_days int default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare v_role text; v_end timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    select role into v_role from public.platform_operators where user_id = auth.uid();
    if v_role is distinct from 'superadmin' then
      raise exception 'Acceso denegado: solo el superadministrador puede cambiar el plan' using errcode = '42501';
    end if;
  end if;
  if p_plan_code not in ('free', 'basic', 'pro') then raise exception 'Plan no válido' using errcode = '22023'; end if;

  select greatest(coalesce(current_period_end, now()), now()) + make_interval(days => greatest(coalesce(p_days, 0), 0))
    into v_end from public.company_subscriptions where company_id = p_company;
  if v_end is null then v_end := now() + make_interval(days => greatest(coalesce(p_days, 0), 0)); end if;

  insert into public.company_subscriptions
    (company_id, plan_code, status, current_period_start, current_period_end, source,
     live_tracking, plus_notifications, recipient_tracking_link, max_orders_per_month, max_admins, max_couriers, updated_at)
  values (
    p_company, p_plan_code, 'active', now(), v_end, 'manual_superadmin',
    p_plan_code in ('basic', 'pro'), p_plan_code = 'pro', p_plan_code = 'pro',
    case p_plan_code when 'free' then 60 when 'basic' then 100 else null end,
    case p_plan_code when 'free' then 1 when 'basic' then 2 else 10 end,
    case p_plan_code when 'free' then 1 when 'basic' then 3 else 10 end,
    now()
  )
  on conflict (company_id) do update
    set plan_code = excluded.plan_code, status = 'active',
        current_period_start = coalesce(public.company_subscriptions.current_period_start, now()),
        current_period_end = excluded.current_period_end, source = 'manual_superadmin',
        live_tracking = excluded.live_tracking, plus_notifications = excluded.plus_notifications,
        recipient_tracking_link = excluded.recipient_tracking_link,
        max_orders_per_month = excluded.max_orders_per_month,
        max_admins = excluded.max_admins, max_couriers = excluded.max_couriers,
        updated_at = now();

  insert into public.subscription_adjustments (company_id, days_added, reason, granted_by_profile_id)
  values (p_company, greatest(coalesce(p_days, 0), 0), 'set_plan:' || p_plan_code, auth.uid());
end;
$$;

revoke all on function public.company_plan_limit(uuid, text) from public, anon;
grant execute on function public.company_plan_limit(uuid, text) to authenticated, service_role;
revoke all on function public.superadmin_set_plan(uuid, text, int) from public, anon, authenticated;
grant execute on function public.superadmin_set_plan(uuid, text, int) to service_role;

commit;
