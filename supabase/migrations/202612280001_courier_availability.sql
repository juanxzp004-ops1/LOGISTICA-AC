-- Disponibilidad del domiciliario (Activo/Inactivo) + ubicación en tiempo real
-- independiente de pedidos + bloqueo operativo autoritativo.
begin;

-- Ubicación en vivo del domiciliario (sin depender de un pedido activo).
create table public.courier_locations (
  id bigint generated always as identity primary key,
  membership_id uuid not null references public.company_memberships(id) on delete cascade,
  company_id uuid not null,
  courier_profile_id uuid not null references public.profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  recorded_at timestamptz not null default now()
);
create index courier_locations_membership_time_idx on public.courier_locations(membership_id, recorded_at desc);
create index courier_locations_company_time_idx on public.courier_locations(company_id, recorded_at desc);
alter table public.courier_locations enable row level security;
create policy courier_locations_admin_read on public.courier_locations for select to authenticated
  using (public.is_company_admin(company_id));
create policy courier_locations_self_read on public.courier_locations for select to authenticated
  using (courier_profile_id = auth.uid());
create policy courier_locations_self_insert on public.courier_locations for insert to authenticated
  with check (courier_profile_id = auth.uid());
grant select, insert on public.courier_locations to authenticated;
grant select, insert, update, delete on public.courier_locations to service_role;

-- El domiciliario alterna su propia disponibilidad.
create or replace function public.set_my_courier_activity(p_state public.courier_activity_state) returns void
language plpgsql security definer set search_path = '' as $$
declare v_membership uuid;
begin
  select id into v_membership from public.company_memberships where user_id = auth.uid() and role = 'courier' and is_active limit 1;
  if v_membership is null then raise exception 'No tienes una membresía de domiciliario activa' using errcode = '42501'; end if;
  insert into public.courier_activity(membership_id, state, changed_by, note) values (v_membership, p_state, auth.uid(), null);
end;
$$;
revoke all on function public.set_my_courier_activity(public.courier_activity_state) from public, anon;
grant execute on function public.set_my_courier_activity(public.courier_activity_state) to authenticated;

-- Último estado del domiciliario autenticado: true si available/busy, false si unavailable.
create or replace function public.courier_is_available() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (a.state in ('available', 'busy'))::boolean
    from public.courier_activity a
    join public.company_memberships m on m.id = a.membership_id
    where m.user_id = auth.uid() and m.role = 'courier' and m.is_active
    order by a.changed_at desc limit 1
  ), false);
$$;
revoke all on function public.courier_is_available() from public, anon;
grant execute on function public.courier_is_available() to authenticated;

-- Inserta la ubicación en vivo del domiciliario (independiente de pedidos).
create or replace function public.insert_courier_location(p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = '' as $$
declare v_membership public.company_memberships%rowtype;
begin
  if auth.uid() is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Coordenadas inválidas' using errcode = '22023';
  end if;
  select * into v_membership from public.company_memberships where user_id = auth.uid() and role = 'courier' and is_active limit 1;
  if v_membership.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into public.courier_locations (membership_id, company_id, courier_profile_id, lat, lng)
  values (v_membership.id, v_membership.company_id, auth.uid(), p_lat, p_lng);
end;
$$;
revoke all on function public.insert_courier_location(double precision, double precision) from public, anon;
grant execute on function public.insert_courier_location(double precision, double precision) to authenticated;

-- Bloqueo operativo: un domiciliario inactivo no puede recoger, iniciar ni entregar.
create or replace function public.set_business_order_status(p_order uuid,p_status public.order_status,p_reason public.non_delivery_reason default null,p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_old public.order_status; v_admin boolean; v_assigned boolean; v_actor uuid := auth.uid();
begin
  select company_id,status into v_company,v_old from public.business_orders where id=p_order for update;
  if v_company is null then raise exception 'Pedido inexistente'; end if;
  v_admin := public.is_company_admin(v_company);
  if v_admin then
    v_assigned := false;
  else
    perform 1 from public.business_order_assignments a
      join public.company_memberships m on m.id=a.courier_membership_id
      join public.profiles p on p.id=m.user_id
      where a.order_id=p_order and a.ended_at is null and m.user_id=v_actor and m.role='courier'
        and m.is_active and p.is_active for update of a,m,p;
    v_assigned := found;
  end if;
  if not v_admin and not v_assigned then raise exception 'No autorizado' using errcode='42501'; end if;
  if not v_admin and not public.courier_is_available() then raise exception 'COURIER_INACTIVE: Actívate para realizar esta acción' using errcode='42501'; end if;
  if p_status='cancelled' and not v_admin then raise exception 'Solo administración puede cancelar' using errcode='42501'; end if;
  if p_status <> 'cancelled' and not v_assigned then raise exception 'Solo el domiciliario asignado puede actualizar el estado' using errcode='42501'; end if;
  if p_status='not_delivered' and p_reason is null then raise exception 'Debe indicar motivo'; end if;
  if p_reason='other' and length(trim(coalesce(p_note,'')))=0 then raise exception 'El motivo otro requiere observación'; end if;
  if not ((v_old='pending' and p_status in ('picked_up','cancelled')) or (v_old='picked_up' and p_status in ('in_transit','not_delivered')) or (v_old='in_transit' and p_status in ('delivered','not_delivered')) or (v_admin and v_old not in ('delivered','not_delivered','cancelled') and p_status='cancelled')) then
    raise exception 'Transición de estado no permitida';
  end if;
  update public.business_orders set status=p_status,updated_by=v_actor,cancelled_at=case when p_status='cancelled' then now() else null end where id=p_order;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,old_status,new_status,reason,note)
  values(v_company,p_order,v_actor,case when p_status='cancelled' then 'cancelled' else 'status_changed' end,v_old,p_status,p_reason,p_note);
  if p_status in ('delivered','not_delivered','cancelled') then
    update public.business_order_assignments set ended_at=now(),ended_by=v_actor,end_reason=p_status::text where order_id=p_order and ended_at is null;
  end if;
end; $$;

commit;
