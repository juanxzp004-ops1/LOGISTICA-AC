-- Solo los pedidos pendientes pueden recibir una asignacion nueva o cambiar
-- de domiciliario. El bloqueo de fila serializa la decision con cambios de
-- estado concurrentes.
create or replace function public.assign_courier(p_order uuid,p_courier_membership uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.order_status;
  v_assignment uuid;
  v_old uuid;
  v_actor uuid := auth.uid();
  v_role public.company_role;
begin
  select company_id,status into v_company,v_status
  from public.business_orders
  where id=p_order
  for update;

  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'No autorizado o pedido inexistente' using errcode='42501';
  end if;
  if v_status is distinct from 'pending' then
    raise exception 'Solo se pueden asignar domiciliarios a pedidos pendientes' using errcode='P0001';
  end if;

  select role into v_role
  from public.company_memberships
  where id=p_courier_membership and company_id=v_company and is_active
  for update;
  if v_role is distinct from 'courier'
     or not exists(
       select 1
       from public.profiles p
       join public.company_memberships m on m.user_id=p.id
       where m.id=p_courier_membership and p.is_active
     ) then
    raise exception 'Domiciliario invalido o inactivo';
  end if;

  select id into v_old
  from public.business_order_assignments
  where order_id=p_order and ended_at is null
  for update;
  if v_old is not null then
    raise exception 'El pedido ya tiene asignacion activa; use reasignacion';
  end if;

  insert into public.business_order_assignments(company_id,order_id,courier_membership_id,assigned_by)
  values(v_company,p_order,p_courier_membership,v_actor)
  returning id into v_assignment;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details)
  values(v_company,p_order,v_actor,'assigned',jsonb_build_object('courier_membership_id',p_courier_membership));
  return v_assignment;
end;
$$;

create or replace function public.reassign_courier(p_order uuid,p_new_membership uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_status public.order_status;
  v_old record;
  v_new uuid;
begin
  select company_id,status into v_company,v_status
  from public.business_orders
  where id=p_order
  for update;

  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'No autorizado' using errcode='42501';
  end if;
  if v_status is distinct from 'pending' then
    raise exception 'Solo se pueden reasignar domiciliarios a pedidos pendientes' using errcode='P0001';
  end if;

  select a.* into v_old
  from public.business_order_assignments a
  where a.order_id=p_order and a.ended_at is null
  for update;
  if not found then
    raise exception 'No existe asignacion activa';
  end if;

  update public.business_order_assignments
  set ended_at=now(),ended_by=auth.uid(),end_reason='reassigned'
  where id=v_old.id;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details)
  values(v_company,p_order,auth.uid(),'unassigned',jsonb_build_object('courier_membership_id',v_old.courier_membership_id,'reason','reassigned'));
  v_new := public.assign_courier(p_order,p_new_membership);
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details)
  values(v_company,p_order,auth.uid(),'reassigned',jsonb_build_object('from',v_old.courier_membership_id,'to',p_new_membership));
  return v_new;
end;
$$;
