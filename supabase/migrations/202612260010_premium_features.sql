-- Funciones premium: ubicación en tiempo real y enlaces públicos de destinatario.
-- - order_location_pings: pings de ubicación del domiciliario (gated por live_tracking).
-- - order_tracking_links: token opaco para el enlace público del destinatario.
-- - has_active_subscription: helper para distinguir SUBSCRIPTION_REQUIRED de FEATURE_LOCKED.
-- - RPCs de negocio protegidas + endpoint público get_order_tracking.
begin;

create table public.order_location_pings (
  id bigint generated always as identity primary key,
  order_id uuid not null,
  company_id uuid not null,
  courier_profile_id uuid not null references public.profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  recorded_at timestamptz not null default now(),
  foreign key (company_id, order_id) references public.business_orders(company_id, id) on delete cascade
);
create index order_location_pings_order_time_idx on public.order_location_pings(order_id, recorded_at desc);
create index order_location_pings_company_time_idx on public.order_location_pings(company_id, recorded_at desc);

create table public.order_tracking_links (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  company_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (company_id, order_id) references public.business_orders(company_id, id) on delete cascade
);

alter table public.order_location_pings enable row level security;
alter table public.order_tracking_links enable row level security;

-- Suscripción activa y vigente (independiente de la feature).
create or replace function public.has_active_subscription(p_company_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.companies c
    join public.company_subscriptions s on s.company_id = c.id
    where c.id = p_company_id
      and c.status = 'active'
      and s.status = 'active'
      and s.current_period_end is not null
      and s.current_period_end > now()
  );
$$;
revoke all on function public.has_active_subscription(uuid) from public, anon;
grant execute on function public.has_active_subscription(uuid) to authenticated, service_role;

-- RLS de ubicación.
create policy order_location_pings_admin_read on public.order_location_pings
  for select to authenticated
  using (public.is_company_admin(company_id) and public.has_company_feature(company_id, 'live_tracking'));
create policy order_location_pings_courier_read on public.order_location_pings
  for select to authenticated
  using (exists (
    select 1 from public.business_order_assignments a
    join public.company_memberships m on m.id = a.courier_membership_id
    where a.order_id = order_location_pings.order_id and a.ended_at is null
      and m.user_id = auth.uid() and m.role = 'courier' and m.is_active
  ));
create policy order_location_pings_courier_insert on public.order_location_pings
  for insert to authenticated
  with check (
    courier_profile_id = auth.uid()
    and exists (
      select 1 from public.business_order_assignments a
      join public.company_memberships m on m.id = a.courier_membership_id
      join public.business_orders o on o.id = a.order_id
      where a.order_id = order_location_pings.order_id and a.ended_at is null
        and m.user_id = auth.uid() and m.role = 'courier' and m.is_active
        and o.status = 'in_transit'
        and public.has_company_feature(o.company_id, 'live_tracking')
    )
  );
revoke update, delete on public.order_location_pings from anon, authenticated;
grant select, insert on public.order_location_pings to authenticated;
grant select, insert, update, delete on public.order_location_pings to service_role;

-- RLS de enlaces de destinatario (solo admin lee sus enlaces; el público usa RPC).
create policy order_tracking_links_admin_read on public.order_tracking_links
  for select to authenticated
  using (public.is_company_admin(company_id));
revoke insert, update, delete on public.order_tracking_links from anon, authenticated;
grant select on public.order_tracking_links to authenticated;
grant select, insert, update, delete on public.order_tracking_links to service_role;

-- Inserta un ping de ubicación (courier con asignación activa, pedido en tránsito, live_tracking).
create or replace function public.insert_order_location_ping(p_order_id uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_company uuid;
  v_status text;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Coordenadas inválidas' using errcode = '22023';
  end if;
  select a.company_id into v_company
  from public.business_order_assignments a
  join public.company_memberships m on m.id = a.courier_membership_id
  where a.order_id = p_order_id and a.ended_at is null
    and m.user_id = v_actor and m.role = 'courier' and m.is_active
  limit 1;
  if v_company is null then raise exception 'No autorizado o pedido sin asignación activa' using errcode = '42501'; end if;
  select status into v_status from public.business_orders where id = p_order_id and company_id = v_company;
  if v_status is distinct from 'in_transit' then raise exception 'La ubicación solo se registra con el pedido en tránsito' using errcode = '42501'; end if;
  if not public.has_active_subscription(v_company) then raise exception 'SUBSCRIPTION_REQUIRED: suscripción activa requerida' using errcode = 'P0001'; end if;
  if not public.has_company_feature(v_company, 'live_tracking') then raise exception 'FEATURE_LOCKED: live_tracking no está habilitado' using errcode = 'P0001'; end if;
  insert into public.order_location_pings (order_id, company_id, courier_profile_id, lat, lng)
  values (p_order_id, v_company, v_actor, p_lat, p_lng);
end;
$$;
revoke all on function public.insert_order_location_ping(uuid, double precision, double precision) from public, anon;
grant execute on function public.insert_order_location_ping(uuid, double precision, double precision) to authenticated;

-- Genera un token opaco para el enlace público (admin + recipient_tracking_link).
create or replace function public.generate_order_tracking_link(p_order_id uuid, p_expires_in_hours int default 24) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_company uuid;
  v_token text;
  v_hash text;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  select company_id into v_company from public.business_orders where id = p_order_id;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.has_active_subscription(v_company) then raise exception 'SUBSCRIPTION_REQUIRED: suscripción activa requerida' using errcode = 'P0001'; end if;
  if not public.has_company_feature(v_company, 'recipient_tracking_link') then raise exception 'FEATURE_LOCKED: recipient_tracking_link no está habilitado' using errcode = 'P0001'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  insert into public.order_tracking_links (order_id, company_id, token_hash, expires_at, created_by)
  values (p_order_id, v_company, v_hash, now() + make_interval(hours => greatest(coalesce(p_expires_in_hours, 24), 1)), v_actor);
  return v_token;
end;
$$;
revoke all on function public.generate_order_tracking_link(uuid, int) from public, anon;
grant execute on function public.generate_order_tracking_link(uuid, int) to authenticated;

-- Revoca un enlace (admin).
create or replace function public.revoke_order_tracking_link(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_hash text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  v_link record;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  select * into v_link from public.order_tracking_links where token_hash = v_hash;
  if v_link.id is null then raise exception 'Enlace no encontrado' using errcode = 'P0001'; end if;
  if not public.is_company_admin(v_link.company_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.order_tracking_links set revoked_at = now() where id = v_link.id;
end;
$$;
revoke all on function public.revoke_order_tracking_link(text) from public, anon;
grant execute on function public.revoke_order_tracking_link(text) to authenticated;

-- Endpoint público: devuelve estado mínimo + eventos + última ubicación (si live_tracking).
create or replace function public.get_order_tracking(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  v_link record;
  v_order record;
  v_events jsonb;
  v_location jsonb;
begin
  select * into v_link from public.order_tracking_links where token_hash = v_hash;
  if v_link.id is null then return jsonb_build_object('error', 'LINK_INVALID'); end if;
  if v_link.revoked_at is not null then return jsonb_build_object('error', 'LINK_REVOKED'); end if;
  if v_link.expires_at is not null and v_link.expires_at <= now() then return jsonb_build_object('error', 'LINK_EXPIRED'); end if;

  select id, company_id, status, customer_name, city, updated_at
    into v_order from public.business_orders where id = v_link.order_id and company_id = v_link.company_id;
  if v_order.id is null then return jsonb_build_object('error', 'ORDER_NOT_FOUND'); end if;

  select coalesce(jsonb_agg(jsonb_build_object('event_type', e.event_type, 'new_status', e.new_status, 'created_at', e.created_at) order by e.created_at), '[]'::jsonb)
    into v_events
    from public.business_order_events e where e.order_id = v_order.id;

  if public.has_company_feature(v_order.company_id, 'live_tracking') then
    select jsonb_build_object('lat', l.lat, 'lng', l.lng, 'recorded_at', l.recorded_at)
      into v_location
      from public.order_location_pings l where l.order_id = v_order.id
      order by l.recorded_at desc limit 1;
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'status', v_order.status,
    'customer_name', v_order.customer_name,
    'city', v_order.city,
    'updated_at', v_order.updated_at,
    'events', v_events,
    'last_location', v_location
  );
end;
$$;
revoke all on function public.get_order_tracking(text) from public;
grant execute on function public.get_order_tracking(text) to anon, authenticated, service_role;

-- Limpieza de pings antiguos (programable con pg_cron).
create or replace function public.cleanup_old_location_pings(p_retention_days int default 90) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  delete from public.order_location_pings where recorded_at < now() - make_interval(days => p_retention_days);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.cleanup_old_location_pings(int) from public, anon, authenticated;
grant execute on function public.cleanup_old_location_pings(int) to service_role;

commit;
