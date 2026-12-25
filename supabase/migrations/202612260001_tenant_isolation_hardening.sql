-- Endurecimiento del aislamiento entre empresas (Etapa 1).
--
-- 1) La LECTURA de pedidos, asignaciones y eventos del domiciliario se limita
--    al asignado ACTUAL (a.ended_at is null). Antes, is_courier_order_participant
--    permitía seguir leyendo pedidos ya reasignados (misma empresa).
-- 2) push_tokens denormaliza company_id (defensa en profundidad) y el registro
--    del token exige membresía activa en una empresa activa.
-- 3) create_company_invitation homogeneiza los mensajes de rechazo para no
--    revelar si un correo ya pertenece a otra empresa o tiene pedidos personales.

begin;

-- ---------------------------------------------------------------
-- 1. Asignado actual (ended_at is null) para las políticas de lectura.
--    is_courier_order_participant queda obsoleto para la lectura del courier.
-- ---------------------------------------------------------------
create or replace function public.is_current_assignee(p_order uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.business_order_assignments a
      join public.company_memberships m on m.id = a.courier_membership_id
      join public.profiles p on p.id = m.user_id
      join public.companies c on c.id = a.company_id
     where a.order_id = p_order
       and a.ended_at is null
       and m.user_id = auth.uid()
       and m.role = 'courier'
       and m.is_active
       and p.is_active
       and c.status = 'active'
  );
$$;
revoke all on function public.is_current_assignee(uuid) from public, anon;
grant execute on function public.is_current_assignee(uuid) to authenticated;

drop policy if exists business_orders_assigned_read on public.business_orders;
create policy business_orders_assigned_read on public.business_orders
  for select to authenticated using (public.is_current_assignee(id));

drop policy if exists assignments_admin_or_assignee_read on public.business_order_assignments;
create policy assignments_admin_or_assignee_read on public.business_order_assignments
  for select to authenticated using (public.is_company_admin(company_id) or public.is_current_assignee(order_id));

drop policy if exists business_events_admin_or_assignee_read on public.business_order_events;
create policy business_events_admin_or_assignee_read on public.business_order_events
  for select to authenticated using (public.is_company_admin(company_id) or public.is_current_assignee(order_id));

-- ---------------------------------------------------------------
-- 2. push_tokens: company_id y validación de membresía activa.
-- ---------------------------------------------------------------
alter table public.push_tokens
  add column if not exists company_id uuid references public.companies(id) on delete set null;

-- Rellena la empresa con la membresía activa de cada usuario (best-effort).
update public.push_tokens pt
   set company_id = m.company_id
  from public.company_memberships m
 where m.user_id = pt.user_id
   and m.is_active;

create index if not exists push_tokens_company_idx on public.push_tokens(company_id);

create or replace function public.register_push_token(p_expo_push_token text, p_platform text default 'android')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_token text := trim(coalesce(p_expo_push_token, ''));
  v_platform text := case when p_platform = 'ios' then 'ios' else 'android' end;
  v_company uuid;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.is_active) then
    raise exception 'La cuenta no está activa' using errcode = '42501';
  end if;
  if length(v_token) < 10 or length(v_token) > 500 then
    raise exception 'Token de notificación inválido' using errcode = '22023';
  end if;
  select m.company_id into v_company
    from public.company_memberships m
    join public.companies c on c.id = m.company_id
   where m.user_id = v_actor and m.is_active and c.status = 'active';
  if exists (select 1 from public.profiles p where p.id = v_actor and p.account_type = 'business')
     and v_company is null then
    raise exception 'La cuenta empresarial no tiene una membresía activa' using errcode = '42501';
  end if;
  -- Si el mismo teléfono cambia de cuenta, el token pasa al usuario actual.
  delete from public.push_tokens where expo_push_token = v_token and user_id <> v_actor;
  insert into public.push_tokens(user_id, company_id, expo_push_token, platform)
  values (v_actor, v_company, v_token, v_platform)
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id,
        company_id = excluded.company_id,
        platform = excluded.platform,
        updated_at = now();
end;
$$;

-- ---------------------------------------------------------------
-- 3. Anti-enumeración en la creación de invitaciones.
-- ---------------------------------------------------------------
create or replace function public.create_company_invitation(p_email text, p_role public.company_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_company uuid;
  v_email text;
  v_id uuid;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if length(v_email) not between 6 and 254 or position('@' in v_email) < 2 or v_email ~ '\s' then
    raise exception 'Correo no válido';
  end if;
  if p_role not in ('admin', 'courier') then
    raise exception 'Solo se pueden invitar administradores o domiciliarios' using errcode = '42501';
  end if;
  select m.company_id into v_company
    from public.company_memberships m
    join public.companies c on c.id = m.company_id
   where m.user_id = v_actor and m.is_active and m.role in ('owner', 'admin') and c.status = 'active';
  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  update public.company_invitations set status = 'expired'
   where status = 'pending' and expires_at <= now();
  if exists (select 1 from public.company_invitations where email = v_email and status = 'pending') then
    raise exception 'No se puede invitar a ese correo en este momento';
  end if;
  -- Mensaje único para "ya vinculado a una empresa" y "ya tiene pedidos
  -- personales": no se revela a qué empresa pertenece el correo.
  if exists (
    select 1 from auth.users u
    where lower(u.email) = v_email
      and (
        exists (select 1 from public.company_memberships m where m.user_id = u.id)
        or exists (select 1 from public.personal_orders o where o.customer_user_id = u.id)
      )
  ) then
    raise exception 'No se puede invitar a ese correo en este momento';
  end if;
  insert into public.company_invitations(company_id, email, role, invited_by)
  values (v_company, v_email, p_role, v_actor) returning id into v_id;
  insert into public.company_invitation_events(invitation_id, actor_user_id, event_type)
  values (v_id, v_actor, 'created');
  return v_id;
end;
$$;

commit;
