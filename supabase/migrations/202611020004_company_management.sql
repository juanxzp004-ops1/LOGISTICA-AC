begin;

create type public.company_invitation_status as enum ('pending', 'accepted', 'revoked', 'expired', 'send_failed');

create table public.company_invitations (
  id uuid primary key default extensions.gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  email text not null check (email = lower(btrim(email)) and length(email) between 6 and 254 and position('@' in email) > 1),
  role public.company_role not null check (role in ('admin', 'courier')),
  status public.company_invitation_status not null default 'pending',
  invited_by uuid not null references public.profiles(id) on delete restrict,
  accepted_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 hour'),
  accepted_at timestamptz,
  unique (id, company_id)
);
create unique index one_pending_invitation_per_email_idx on public.company_invitations(email) where status = 'pending';
create index company_invitations_company_idx on public.company_invitations(company_id, created_at desc);

create table public.company_membership_events (
  id uuid primary key default extensions.gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  membership_id uuid not null,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('invitation_accepted', 'activated', 'deactivated')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (company_id, membership_id) references public.company_memberships(company_id, id) on delete restrict
);
create index company_membership_events_company_idx on public.company_membership_events(company_id, created_at desc);

create table public.company_invitation_events (
  id uuid primary key default extensions.gen_random_uuid(),
  invitation_id uuid not null references public.company_invitations(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('created', 'sent', 'accepted', 'revoked', 'expired', 'send_failed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index company_invitation_events_invitation_idx on public.company_invitation_events(invitation_id, created_at);

-- Las invitaciones nuevas no dan acceso a pedidos personales antes de aceptarse.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_active boolean;
begin
  select not exists (
    select 1 from public.company_invitations i
    where i.email = lower(coalesce(new.email, '')) and i.status = 'pending' and i.expires_at > now()
  ) into v_active;
  insert into public.profiles(id, display_name, phone, account_type, is_active)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), 'Usuario'),
          nullif(trim(new.raw_user_meta_data->>'phone'), ''), 'natural_person', v_active);
  return new;
end; $$;

-- El enlace de invitación puede emitir una sesión limitada para aceptar la membresía.
-- RLS y las RPC personales siguen rechazando perfiles inactivos.
create or replace function public.reject_inactive_auth_user(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_email text;
  v_method text;
  v_account_type text;
  v_active boolean;
  v_role text;
  v_company_id uuid;
  v_company_status text;
  v_claims jsonb;
  v_logistica_claim jsonb;
  v_pending_invite boolean := false;
begin
  begin
    v_user_id := (event->>'user_id')::uuid;
    v_method := event->>'authentication_method';
  exception when others then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La cuenta no tiene una identidad válida'));
  end;
  select p.account_type::text, p.is_active, lower(u.email)
    into v_account_type, v_active, v_email
    from public.profiles p join auth.users u on u.id = p.id
   where p.id = v_user_id;
  if v_account_type is null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La cuenta no tiene un perfil'));
  end if;
  if not v_active then
    select exists (
      select 1 from public.company_invitations i join public.companies c on c.id = i.company_id
       where i.email = v_email and i.status = 'pending' and i.expires_at > now()
         and c.status = 'active' and v_method = 'invite'
    ) into v_pending_invite;
    if not v_pending_invite then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La cuenta está inactiva o no tiene perfil'));
    end if;
  end if;

  if v_account_type = 'natural_person' then
    if exists (select 1 from public.company_memberships m where m.user_id = v_user_id) then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'El perfil personal tiene una membresía empresarial inválida'));
    end if;
    v_role := 'personal'; v_company_id := null;
  elsif v_account_type = 'business' then
    select m.role::text, m.company_id, c.status::text
      into v_role, v_company_id, v_company_status
      from public.company_memberships m join public.companies c on c.id = m.company_id
     where m.user_id = v_user_id and m.is_active;
    if v_role is null or v_company_status is distinct from 'active' or not v_active then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La cuenta empresarial no tiene una empresa y membresía activas'));
    end if;
  else
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'El tipo de perfil no está autorizado'));
  end if;

  v_claims := event->'claims';
  if jsonb_typeof(v_claims) is distinct from 'object'
     or (v_claims ? 'app_metadata' and jsonb_typeof(v_claims->'app_metadata') is distinct from 'object') then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La solicitud no contiene claims válidos'));
  end if;
  v_logistica_claim := jsonb_build_object('profile_id', v_user_id, 'account_type', v_account_type, 'role', v_role, 'company_id', v_company_id);
  v_claims := jsonb_set(v_claims, '{app_metadata}', coalesce(v_claims->'app_metadata', '{}'::jsonb) || jsonb_build_object('logistica', v_logistica_claim), true);
  return jsonb_build_object('claims', v_claims);
end; $$;

create function public.create_company_invitation(p_email text, p_role public.company_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_company uuid; v_email text; v_existing uuid; v_id uuid;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if length(v_email) not between 6 and 254 or position('@' in v_email) < 2 or v_email ~ '\s' then raise exception 'Correo no válido'; end if;
  if p_role not in ('admin', 'courier') then raise exception 'Solo se pueden invitar administradores o domiciliarios' using errcode = '42501'; end if;
  select m.company_id into v_company from public.company_memberships m join public.companies c on c.id = m.company_id
   where m.user_id = v_actor and m.is_active and m.role in ('owner', 'admin') and c.status = 'active';
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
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

create function public.accept_my_company_invitation()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_email text; v_invite public.company_invitations%rowtype; v_membership uuid;
begin
  if v_actor is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  select lower(email) into v_email from auth.users where id = v_actor and email_confirmed_at is not null;
  if v_email is null then raise exception 'Confirma el correo antes de aceptar la invitación' using errcode = '42501'; end if;
  update public.company_invitations set status = 'expired'
   where email = v_email and status = 'pending' and expires_at <= now();
  select * into v_invite from public.company_invitations i
   where i.email = v_email and i.status = 'pending' and i.expires_at > now() for update;
  if not found then raise exception 'No existe una invitación vigente para el correo autenticado' using errcode = '42501'; end if;
  if not exists (select 1 from public.companies c where c.id = v_invite.company_id and c.status = 'active') then raise exception 'La empresa de la invitación no está activa'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.account_type = 'natural_person') then raise exception 'El perfil no puede convertirse en miembro empresarial'; end if;
  if exists (select 1 from public.company_memberships m where m.user_id = v_actor) then raise exception 'La cuenta ya está vinculada a una empresa'; end if;
  if exists (select 1 from public.personal_orders o where o.customer_user_id = v_actor) then raise exception 'La cuenta ya tiene pedidos personales y no se puede convertir'; end if;
  update public.profiles set account_type = 'business', is_active = true where id = v_actor;
  insert into public.company_memberships(company_id, user_id, role, is_active, created_by)
  values (v_invite.company_id, v_actor, v_invite.role, true, v_invite.invited_by) returning id into v_membership;
  if v_invite.role = 'courier' then
    insert into public.courier_details(company_id, membership_id) values (v_invite.company_id, v_membership);
    insert into public.courier_activity(membership_id, state, changed_by, note) values (v_membership, 'unavailable', v_actor, 'Membresía aceptada');
  end if;
  update public.company_invitations set status = 'accepted', accepted_by = v_actor, accepted_at = now() where id = v_invite.id;
  insert into public.company_invitation_events(invitation_id, actor_user_id, event_type) values (v_invite.id, v_actor, 'accepted');
  insert into public.company_membership_events(company_id, membership_id, actor_user_id, event_type, details)
  values (v_invite.company_id, v_membership, v_actor, 'invitation_accepted', jsonb_build_object('invitation_id', v_invite.id, 'role', v_invite.role));
  return v_membership;
end; $$;

create function public.revoke_company_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_actor uuid := auth.uid();
begin
  select company_id into v_company from public.company_invitations where id = p_invitation for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.company_invitations set status = 'revoked' where id = p_invitation and status = 'pending';
  if not found then raise exception 'La invitación ya no está pendiente'; end if;
  insert into public.company_invitation_events(invitation_id, actor_user_id, event_type) values (p_invitation, v_actor, 'revoked');
end; $$;

create function public.record_invitation_delivery(p_invitation uuid, p_delivered boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status public.company_invitation_status;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor puede registrar el envío' using errcode = '42501'; end if;
  if p_delivered then
    insert into public.company_invitation_events(invitation_id, actor_user_id, event_type) select id, invited_by, 'sent' from public.company_invitations where id = p_invitation and status = 'pending';
  else
    update public.company_invitations set status = 'send_failed' where id = p_invitation and status = 'pending' returning status into v_status;
    if v_status is not null then insert into public.company_invitation_events(invitation_id, event_type) values (p_invitation, 'send_failed'); end if;
  end if;
end; $$;

create function public.activate_company_member(p_membership uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_user uuid; v_role public.company_role; v_actor uuid := auth.uid();
begin
  select company_id, user_id, role into v_company, v_user, v_role from public.company_memberships where id = p_membership for update;
  if v_company is null or v_role not in ('admin', 'courier') or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from public.companies where id = v_company and status = 'active') then raise exception 'La empresa no está activa'; end if;
  if exists (select 1 from public.company_memberships where user_id = v_user and id <> p_membership and is_active) then raise exception 'La cuenta está vinculada a otra membresía'; end if;
  update public.profiles set is_active = true where id = v_user and account_type = 'business';
  if not found then raise exception 'El perfil no puede reactivarse'; end if;
  update public.company_memberships set is_active = true where id = p_membership and not is_active;
  if not found then raise exception 'La membresía ya está activa'; end if;
  if v_role = 'courier' then insert into public.courier_activity(membership_id, state, changed_by, note) values (p_membership, 'unavailable', v_actor, 'Membresía reactivada'); end if;
  insert into public.company_membership_events(company_id, membership_id, actor_user_id, event_type) values (v_company, p_membership, v_actor, 'activated');
end; $$;

create or replace function public.deactivate_courier(p_membership uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_user uuid; v_count integer := 0; r record; v_actor uuid := auth.uid();
begin
  select company_id, user_id into v_company, v_user from public.company_memberships where id = p_membership and role = 'courier' for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
  for r in select * from public.business_order_assignments where courier_membership_id = p_membership and ended_at is null for update loop
    update public.business_order_assignments set ended_at = now(), ended_by = v_actor, end_reason = 'courier_deactivated' where id = r.id;
    insert into public.business_order_events(company_id, order_id, actor_user_id, event_type, details)
      values (v_company, r.order_id, v_actor, 'unassigned', jsonb_build_object('courier_membership_id', p_membership, 'reason', 'courier_deactivated'));
    v_count := v_count + 1;
  end loop;
  update public.company_memberships set is_active = false where id = p_membership;
  update public.profiles set is_active = false where id = v_user;
  insert into public.courier_activity(membership_id, state, changed_by, note) values (p_membership, 'unavailable', v_actor, 'Domiciliario desactivado');
  insert into public.company_membership_events(company_id, membership_id, actor_user_id, event_type, details)
    values (v_company, p_membership, v_actor, 'deactivated', jsonb_build_object('closed_assignments', v_count));
  return v_count;
end; $$;

create or replace function public.deactivate_company_admin(p_membership uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_role public.company_role; v_target uuid; v_actor uuid := auth.uid();
begin
  select company_id, role, user_id into v_company, v_role, v_target from public.company_memberships where id = p_membership for update;
  if v_company is null or not public.is_company_admin(v_company) or v_role <> 'admin' or v_target = v_actor then
    raise exception 'No autorizado; no se puede desactivar al propietario ni a uno mismo' using errcode = '42501';
  end if;
  update public.company_memberships set is_active = false where id = p_membership;
  update public.profiles set is_active = false where id = v_target;
  insert into public.company_membership_events(company_id, membership_id, actor_user_id, event_type)
    values (v_company, p_membership, v_actor, 'deactivated');
end; $$;

create trigger company_membership_events_immutable before update or delete on public.company_membership_events for each row execute function public.guard_event_immutability();
create trigger company_invitation_events_immutable before update or delete on public.company_invitation_events for each row execute function public.guard_event_immutability();

alter table public.company_invitations enable row level security;
alter table public.company_invitation_events enable row level security;
alter table public.company_membership_events enable row level security;
create policy company_invitations_admin_read on public.company_invitations for select to authenticated using (public.is_company_admin(company_id));
create policy company_invitation_events_admin_read on public.company_invitation_events for select to authenticated
  using (exists (select 1 from public.company_invitations i where i.id = invitation_id and public.is_company_admin(i.company_id)));
create policy company_membership_events_admin_read on public.company_membership_events for select to authenticated using (public.is_company_admin(company_id));
grant select on public.company_invitations, public.company_invitation_events, public.company_membership_events to authenticated;
revoke insert, update, delete on public.company_invitations, public.company_invitation_events, public.company_membership_events from anon, authenticated;
grant usage on type public.company_invitation_status to authenticated;
grant execute on function public.create_company_invitation(text, public.company_role), public.accept_my_company_invitation(), public.revoke_company_invitation(uuid), public.activate_company_member(uuid) to authenticated;
grant execute on function public.record_invitation_delivery(uuid, boolean) to service_role;
revoke execute on function public.record_invitation_delivery(uuid, boolean) from public, anon, authenticated;

commit;
