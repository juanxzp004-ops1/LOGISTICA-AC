-- LOGISTICA A&C: base relacional, autorización, auditoría y RPC transaccionales.
-- Ejecutar únicamente en Supabase local durante esta etapa.
begin;

create extension if not exists pgcrypto with schema extensions;

create type public.account_type as enum ('business', 'natural_person');
create type public.company_status as enum ('active', 'suspended', 'closed');
create type public.company_role as enum ('owner', 'admin', 'courier');
create type public.courier_activity_state as enum ('available', 'busy', 'unavailable');
create type public.order_status as enum ('pending', 'picked_up', 'in_transit', 'delivered', 'not_delivered', 'cancelled');
create type public.payment_method as enum ('cash', 'transfer', 'card', 'other', 'not_applicable');
create type public.payment_status as enum ('pending', 'paid', 'not_paid', 'partially_paid', 'not_applicable');
create type public.non_delivery_reason as enum ('customer_unresponsive', 'customer_absent', 'wrong_address', 'customer_rejected', 'product_issue', 'other');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text not null check (length(trim(display_name)) > 0),
  phone text,
  account_type public.account_type not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  legal_name text,
  status public.company_status not null default 'active',
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  user_id uuid not null unique references public.profiles(id) on delete restrict,
  role public.company_role not null,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (company_id, id)
);
create unique index company_one_owner_idx on public.company_memberships(company_id) where role = 'owner';
create index company_memberships_company_idx on public.company_memberships(company_id, role, is_active);

create table public.courier_details (
  company_id uuid not null,
  membership_id uuid primary key references public.company_memberships(id) on delete restrict,
  employee_code text,
  notes text,
  created_at timestamptz not null default now(),
  foreign key (company_id,membership_id) references public.company_memberships(company_id,id) on delete restrict
);
create unique index courier_employee_code_idx on public.courier_details(company_id, employee_code) where employee_code is not null;

create table public.courier_activity (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.company_memberships(id) on delete restrict,
  state public.courier_activity_state not null,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now(),
  note text
);
create index courier_activity_latest_idx on public.courier_activity(membership_id, changed_at desc);

create table public.business_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  customer_name text not null check (length(trim(customer_name)) > 0),
  customer_phone text not null check (length(trim(customer_phone)) > 0),
  address text not null check (length(trim(address)) > 0),
  neighborhood text,
  city text not null check (length(trim(city)) > 0),
  delivery_instructions text,
  description text not null check (length(trim(description)) > 0),
  amount_to_collect numeric(12,2) not null default 0 check (amount_to_collect >= 0),
  payment_method public.payment_method not null default 'not_applicable',
  payment_status public.payment_status not null default 'not_applicable',
  status public.order_status not null default 'pending',
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check ((payment_method = 'not_applicable') = (payment_status = 'not_applicable')),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  unique (company_id, id)
);
create index business_orders_company_status_created_idx on public.business_orders(company_id, status, created_at desc);
create index business_orders_customer_phone_idx on public.business_orders(company_id, customer_phone);

create table public.business_order_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  order_id uuid not null,
  courier_membership_id uuid not null,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references public.profiles(id) on delete restrict,
  end_reason text,
  foreign key (company_id, order_id) references public.business_orders(company_id, id) on delete restrict,
  foreign key (company_id, courier_membership_id) references public.company_memberships(company_id, id) on delete restrict,
  check ((ended_at is null) = (ended_by is null))
);
create unique index one_active_assignment_per_order_idx on public.business_order_assignments(order_id) where ended_at is null;
create index assignment_courier_active_idx on public.business_order_assignments(courier_membership_id, ended_at, assigned_at desc);

create table public.business_order_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  order_id uuid not null,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('created','edited','assigned','reassigned','unassigned','status_changed','cancelled')),
  old_status public.order_status,
  new_status public.order_status,
  reason public.non_delivery_reason,
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (company_id, order_id) references public.business_orders(company_id, id) on delete restrict,
  check (reason is distinct from 'other' or length(trim(coalesce(note,''))) > 0),
  check ((new_status = 'not_delivered' and reason is not null) or (new_status is distinct from 'not_delivered' and reason is null))
);
create index business_order_events_order_idx on public.business_order_events(order_id, created_at desc);

create table public.personal_orders (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null references public.profiles(id) on delete restrict,
  customer_name text not null check (length(trim(customer_name)) > 0),
  customer_phone text not null check (length(trim(customer_phone)) > 0),
  address text not null check (length(trim(address)) > 0),
  neighborhood text,
  city text not null check (length(trim(city)) > 0),
  delivery_instructions text,
  description text not null check (length(trim(description)) > 0),
  amount_to_collect numeric(12,2) not null default 0 check (amount_to_collect >= 0),
  payment_method public.payment_method not null default 'not_applicable',
  payment_status public.payment_status not null default 'not_applicable',
  status public.order_status not null default 'pending' check (status in ('pending','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check ((payment_method = 'not_applicable') = (payment_status = 'not_applicable')),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index personal_orders_owner_created_idx on public.personal_orders(customer_user_id, created_at desc);

create table public.personal_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.personal_orders(id) on delete restrict,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('created','edited','cancelled')),
  old_status public.order_status,
  new_status public.order_status,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index personal_order_events_order_idx on public.personal_order_events(order_id, created_at desc);

-- Perfil automático: la cuenta nunca obtiene rol empresarial por registrarse.
create function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name, phone, account_type)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), 'Usuario'),
          nullif(trim(new.raw_user_meta_data->>'phone'), ''), 'natural_person');
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end; $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger business_orders_touch before update on public.business_orders for each row execute function public.touch_updated_at();
create trigger personal_orders_touch before update on public.personal_orders for each row execute function public.touch_updated_at();

-- Funciones auxiliares SECURITY DEFINER evitan recursión al inspeccionar membresías.
create function public.is_company_admin(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.company_memberships m join public.profiles p on p.id=m.user_id
    join public.companies c on c.id=m.company_id where m.company_id=p_company and m.user_id=auth.uid()
    and m.role in ('owner','admin') and m.is_active and p.is_active and c.status='active')
$$;
create function public.is_company_member(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.company_memberships m join public.profiles p on p.id=m.user_id
    join public.companies c on c.id=m.company_id where m.company_id=p_company and m.user_id=auth.uid()
    and m.is_active and p.is_active and c.status='active')
$$;
create function public.is_assigned_courier(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.business_order_assignments a
    join public.company_memberships m on m.id=a.courier_membership_id
    join public.profiles p on p.id=m.user_id join public.companies c on c.id=a.company_id
    where a.order_id=p_order and a.ended_at is null and m.user_id=auth.uid() and m.role='courier'
      and m.is_active and p.is_active and c.status='active')
$$;
create function public.is_courier_order_participant(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.business_order_assignments a
    join public.company_memberships m on m.id=a.courier_membership_id
    join public.profiles p on p.id=m.user_id join public.companies c on c.id=m.company_id
    where a.order_id=p_order and m.user_id=auth.uid() and m.is_active and p.is_active and c.status='active')
$$;
create function public.current_membership_id(p_company uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.company_memberships m join public.profiles p on p.id=m.user_id
  where m.company_id=p_company and m.user_id=auth.uid() and m.is_active and p.is_active limit 1
$$;

-- Auth Hook: impide emitir o renovar JWT para perfiles ausentes o inactivos.
-- Se habilita desde supabase/config.toml local o Authentication > Hooks en el proyecto.
create function public.reject_inactive_auth_user(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_active boolean;
begin
  select p.is_active into v_active from public.profiles p where p.id=(event->>'user_id')::uuid;
  if v_active is distinct from true then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','La cuenta está inactiva o no tiene perfil'));
  end if;
  return jsonb_build_object('claims',event->'claims');
end; $$;

-- Alta empresarial reservada al servidor privilegiado (service_role / sesión sin usuario).
create function public.create_company_with_owner(p_name text, p_legal_name text, p_owner uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_company uuid;
begin
  if auth.uid() is not null and coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Operación reservada al operador autorizado' using errcode='42501';
  end if;
  if not exists(select 1 from public.profiles where id=p_owner and is_active) then
    raise exception 'El perfil del propietario debe existir y estar activo';
  end if;
  if exists(select 1 from public.personal_orders where customer_user_id=p_owner) then
    raise exception 'Una cuenta con pedidos personales no se puede convertir en cuenta empresarial';
  end if;
  if exists(select 1 from public.company_memberships where user_id=p_owner) then
    raise exception 'El usuario ya pertenece a una empresa';
  end if;
  update public.profiles set account_type='business' where id=p_owner;
  insert into public.companies(name,legal_name,created_by) values(trim(p_name),nullif(trim(p_legal_name),''),p_owner) returning id into v_company;
  insert into public.company_memberships(company_id,user_id,role,created_by) values(v_company,p_owner,'owner',p_owner);
  return v_company;
end; $$;

-- Invitación/alta de empleado: el servidor crea auth.users; RPC agrega la membresía.
create function public.add_company_member(p_company uuid,p_user uuid,p_role public.company_role,p_employee_code text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_company_admin(p_company) or p_role='owner' then raise exception 'No autorizado' using errcode='42501'; end if;
  if exists(select 1 from public.company_memberships where user_id=p_user) then raise exception 'El usuario ya pertenece a una empresa'; end if;
  if exists(select 1 from public.personal_orders where customer_user_id=p_user) then raise exception 'La cuenta con pedidos personales no se puede convertir en cuenta empresarial'; end if;
  if not exists(select 1 from public.profiles where id=p_user and is_active and account_type='natural_person') then raise exception 'Perfil inválido'; end if;
  update public.profiles set account_type='business' where id=p_user;
  insert into public.company_memberships(company_id,user_id,role,created_by)
  values(p_company,p_user,p_role,auth.uid()) returning id into v_id;
  if p_role='courier' then
    insert into public.courier_details(company_id,membership_id,employee_code) values(p_company,v_id,nullif(trim(p_employee_code),''));
    insert into public.courier_activity(membership_id,state,changed_by) values(v_id,'unavailable',auth.uid());
  end if;
  return v_id;
end; $$;

create function public.assign_courier(p_order uuid,p_courier_membership uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_assignment uuid; v_old uuid; v_actor uuid := auth.uid(); v_role public.company_role;
begin
  select company_id into v_company from public.business_orders where id=p_order for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado o pedido inexistente' using errcode='42501'; end if;
  select role into v_role from public.company_memberships where id=p_courier_membership and company_id=v_company and is_active for update;
  if v_role is distinct from 'courier' or not exists(select 1 from public.profiles p join public.company_memberships m on m.user_id=p.id where m.id=p_courier_membership and p.is_active)
     then raise exception 'Domiciliario inválido o inactivo'; end if;
  if exists(select 1 from public.business_orders where id=p_order and status in ('delivered','not_delivered','cancelled')) then raise exception 'El pedido no admite asignación'; end if;
  select id into v_old from public.business_order_assignments where order_id=p_order and ended_at is null for update;
  if v_old is not null then raise exception 'El pedido ya tiene asignación activa; use reasignación'; end if;
  insert into public.business_order_assignments(company_id,order_id,courier_membership_id,assigned_by) values(v_company,p_order,p_courier_membership,v_actor) returning id into v_assignment;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details) values(v_company,p_order,v_actor,'assigned',jsonb_build_object('courier_membership_id',p_courier_membership));
  return v_assignment;
end; $$;

create function public.reassign_courier(p_order uuid,p_new_membership uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_old record; v_new uuid;
begin
  select company_id into v_company from public.business_orders where id=p_order for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  select a.* into v_old from public.business_order_assignments a where a.order_id=p_order and a.ended_at is null for update;
  if not found then raise exception 'No existe asignación activa'; end if;
  update public.business_order_assignments set ended_at=now(),ended_by=auth.uid(),end_reason='reassigned' where id=v_old.id;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details) values(v_company,p_order,auth.uid(),'unassigned',jsonb_build_object('courier_membership_id',v_old.courier_membership_id,'reason','reassigned'));
  v_new := public.assign_courier(p_order,p_new_membership);
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details) values(v_company,p_order,auth.uid(),'reassigned',jsonb_build_object('from',v_old.courier_membership_id,'to',p_new_membership));
  return v_new;
end; $$;

create function public.deactivate_courier(p_membership uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_user uuid; v_count integer := 0; r record;
begin
  select company_id,user_id into v_company,v_user from public.company_memberships where id=p_membership and role='courier' for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  for r in select * from public.business_order_assignments where courier_membership_id=p_membership and ended_at is null for update loop
    update public.business_order_assignments set ended_at=now(),ended_by=auth.uid(),end_reason='courier_deactivated' where id=r.id;
    insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details)
      values(v_company,r.order_id,auth.uid(),'unassigned',jsonb_build_object('courier_membership_id',p_membership,'reason','courier_deactivated'));
    v_count := v_count+1;
  end loop;
  update public.company_memberships set is_active=false where id=p_membership;
  update public.profiles set is_active=false where id=v_user;
  return v_count;
end; $$;

create function public.set_courier_activity(p_membership uuid,p_state public.courier_activity_state,p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.company_memberships where id=p_membership and role='courier' and is_active;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado o domiciliario inactivo' using errcode='42501'; end if;
  insert into public.courier_activity(membership_id,state,changed_by,note) values(p_membership,p_state,auth.uid(),p_note);
end; $$;

create function public.deactivate_company_admin(p_membership uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_role public.company_role; v_target uuid;
begin
  select company_id,role,user_id into v_company,v_role,v_target from public.company_memberships where id=p_membership for update;
  if v_company is null or not public.is_company_admin(v_company) or v_role <> 'admin' or v_target=auth.uid() then
    raise exception 'No autorizado; no se puede desactivar al propietario ni a uno mismo' using errcode='42501';
  end if;
  update public.company_memberships set is_active=false where id=p_membership;
  update public.profiles set is_active=false where id=v_target;
end; $$;

create function public.set_business_order_status(p_order uuid,p_status public.order_status,p_reason public.non_delivery_reason default null,p_note text default null) returns void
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

create function public.create_business_order(p_company uuid,p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_city text,p_instructions text,p_description text,p_amount numeric,p_method public.payment_method,p_payment public.payment_status)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_company_admin(p_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  insert into public.business_orders(company_id,customer_name,customer_phone,address,neighborhood,city,delivery_instructions,description,amount_to_collect,payment_method,payment_status,created_by,updated_by)
  values(p_company,trim(p_customer_name),trim(p_customer_phone),trim(p_address),nullif(trim(p_neighborhood),''),trim(p_city),p_instructions,trim(p_description),p_amount,p_method,p_payment,auth.uid(),auth.uid()) returning id into v_id;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,new_status) values(p_company,v_id,auth.uid(),'created','pending');
  return v_id;
end; $$;

create function public.edit_business_order(p_order uuid,p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_city text,p_instructions text,p_description text,p_amount numeric,p_method public.payment_method,p_payment public.payment_status) returns void
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_status public.order_status; v_before jsonb; v_after jsonb;
begin
  select company_id,status,to_jsonb(b) into v_company,v_status,v_before from public.business_orders b where id=p_order for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  if v_status in ('delivered','not_delivered','cancelled') then raise exception 'Pedido cerrado'; end if;
  update public.business_orders set customer_name=trim(p_customer_name),customer_phone=trim(p_customer_phone),address=trim(p_address),neighborhood=nullif(trim(p_neighborhood),''),city=trim(p_city),delivery_instructions=p_instructions,description=trim(p_description),amount_to_collect=p_amount,payment_method=p_method,payment_status=p_payment,updated_by=auth.uid() where id=p_order returning to_jsonb(business_orders) into v_after;
  insert into public.business_order_events(company_id,order_id,actor_user_id,event_type,details) values(v_company,p_order,auth.uid(),'edited',jsonb_build_object('before',v_before,'after',v_after));
end; $$;

create function public.cancel_business_order(p_order uuid,p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_company_admin((select company_id from public.business_orders where id=p_order)) then raise exception 'No autorizado' using errcode='42501'; end if;
  perform public.set_business_order_status(p_order,'cancelled',null,p_note);
end; $$;

create function public.create_personal_order(p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_city text,p_instructions text,p_description text,p_amount numeric,p_method public.payment_method,p_payment public.payment_status)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and account_type='natural_person' and is_active) then raise exception 'Solo personas naturales activas'; end if;
  insert into public.personal_orders(customer_user_id,customer_name,customer_phone,address,neighborhood,city,delivery_instructions,description,amount_to_collect,payment_method,payment_status)
  values(auth.uid(),trim(p_customer_name),trim(p_customer_phone),trim(p_address),nullif(trim(p_neighborhood),''),trim(p_city),p_instructions,trim(p_description),p_amount,p_method,p_payment) returning id into v_id;
  insert into public.personal_order_events(order_id,actor_user_id,event_type,new_status) values(v_id,auth.uid(),'created','pending');
  return v_id;
end; $$;

create function public.edit_personal_order(p_order uuid,p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_city text,p_instructions text,p_description text,p_amount numeric,p_method public.payment_method,p_payment public.payment_status) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb; v_after jsonb; v_status public.order_status;
begin
  select to_jsonb(o),status into v_before,v_status from public.personal_orders o where id=p_order and customer_user_id=auth.uid()
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_type='natural_person' and p.is_active) for update;
  if not found or v_status <> 'pending' then raise exception 'Solo se pueden editar pedidos propios pendientes' using errcode='42501'; end if;
  update public.personal_orders set customer_name=trim(p_customer_name),customer_phone=trim(p_customer_phone),address=trim(p_address),neighborhood=nullif(trim(p_neighborhood),''),city=trim(p_city),delivery_instructions=p_instructions,description=trim(p_description),amount_to_collect=p_amount,payment_method=p_method,payment_status=p_payment where id=p_order returning to_jsonb(personal_orders) into v_after;
  insert into public.personal_order_events(order_id,actor_user_id,event_type,details) values(p_order,auth.uid(),'edited',jsonb_build_object('before',v_before,'after',v_after));
end; $$;

create function public.cancel_personal_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.personal_orders set status='cancelled',cancelled_at=now() where id=p_order and customer_user_id=auth.uid() and status='pending'
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_type='natural_person' and p.is_active);
  if not found then raise exception 'Solo se pueden cancelar pedidos propios pendientes' using errcode='42501'; end if;
  insert into public.personal_order_events(order_id,actor_user_id,event_type,old_status,new_status) values(p_order,auth.uid(),'cancelled','pending','cancelled');
end; $$;

-- Proteger invariantes de rol/perfil también frente a cambios accidentales del servidor.
create function public.guard_profile_identity() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id,new.account_type) is distinct from (old.id,old.account_type) and coalesce(auth.role(),'') <> 'service_role' then raise exception 'No se puede cambiar identidad o tipo de cuenta' using errcode='42501'; end if;
  return new;
end; $$;
create trigger profiles_identity_guard before update on public.profiles for each row execute function public.guard_profile_identity();
create function public.guard_membership_changes() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Use las operaciones autorizadas de administración' using errcode='42501'; end if;
  return coalesce(new,old);
end; $$;
create trigger membership_guard before update or delete on public.company_memberships for each row execute function public.guard_membership_changes();
create function public.guard_event_immutability() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'El historial es inmutable' using errcode='42501'; end; $$;
create trigger business_events_immutable before update or delete on public.business_order_events for each row execute function public.guard_event_immutability();
create trigger personal_events_immutable before update or delete on public.personal_order_events for each row execute function public.guard_event_immutability();

-- RLS y mínimo privilegio.
alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_memberships enable row level security;
alter table public.courier_details enable row level security;
alter table public.courier_activity enable row level security;
alter table public.business_orders enable row level security;
alter table public.business_order_assignments enable row level security;
alter table public.business_order_events enable row level security;
alter table public.personal_orders enable row level security;
alter table public.personal_order_events enable row level security;

create policy profiles_read_self_or_company_admin on public.profiles for select to authenticated using (
  (id=auth.uid() and is_active) or exists(select 1 from public.company_memberships me join public.company_memberships target on target.company_id=me.company_id
    where me.user_id=auth.uid() and me.is_active and me.role in ('owner','admin') and target.user_id=profiles.id and target.is_active)
);
create policy profiles_auth_hook_read on public.profiles for select to supabase_auth_admin using (true);
create policy profiles_update_self_contact on public.profiles for update to authenticated using (id=auth.uid() and is_active) with check(id=auth.uid() and is_active);
create policy companies_read_member on public.companies for select to authenticated using(public.is_company_member(id));
create policy memberships_read_self_or_admin on public.company_memberships for select to authenticated using((user_id=auth.uid() and is_active and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_active)) or public.is_company_admin(company_id));
create policy courier_details_admin_read on public.courier_details for select to authenticated using(exists(select 1 from public.company_memberships m where m.id=membership_id and public.is_company_admin(m.company_id)) or exists(select 1 from public.company_memberships m join public.profiles p on p.id=m.user_id where m.id=membership_id and m.user_id=auth.uid() and m.is_active and p.is_active));
create policy courier_activity_admin_or_self_read on public.courier_activity for select to authenticated using(exists(select 1 from public.company_memberships m join public.profiles p on p.id=m.user_id where m.id=membership_id and (public.is_company_admin(m.company_id) or (m.user_id=auth.uid() and m.is_active and p.is_active))));
create policy business_orders_admin_read on public.business_orders for select to authenticated using(public.is_company_admin(company_id));
create policy business_orders_assigned_read on public.business_orders for select to authenticated using(public.is_courier_order_participant(id));
create policy assignments_admin_or_assignee_read on public.business_order_assignments for select to authenticated using(public.is_company_admin(company_id) or public.is_courier_order_participant(order_id));
create policy business_events_admin_or_assignee_read on public.business_order_events for select to authenticated using(public.is_company_admin(company_id) or public.is_courier_order_participant(order_id));
create policy personal_orders_owner_read on public.personal_orders for select to authenticated using(customer_user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_type='natural_person' and p.is_active));
create policy personal_events_owner_read on public.personal_order_events for select to authenticated using(exists(select 1 from public.personal_orders o join public.profiles p on p.id=o.customer_user_id where o.id=order_id and o.customer_user_id=auth.uid() and p.account_type='natural_person' and p.is_active));

-- No se permite escritura directa sobre roles, asignaciones, pedidos ni eventos.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles,public.companies,public.company_memberships,public.courier_details,public.courier_activity,
  public.business_orders,public.business_order_assignments,public.business_order_events,public.personal_orders,public.personal_order_events to authenticated;
grant update(display_name,phone) on public.profiles to authenticated;
grant usage on type public.account_type,public.company_status,public.company_role,public.courier_activity_state,public.order_status,public.payment_method,public.payment_status,public.non_delivery_reason to authenticated;
grant usage on schema public to supabase_auth_admin;
grant select(id,is_active) on public.profiles to supabase_auth_admin;
grant execute on function public.reject_inactive_auth_user(jsonb) to supabase_auth_admin;
revoke execute on function public.reject_inactive_auth_user(jsonb) from public,anon,authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_company_admin(uuid),public.is_company_member(uuid),public.is_assigned_courier(uuid),public.is_courier_order_participant(uuid),public.current_membership_id(uuid) to authenticated;
grant execute on function public.add_company_member(uuid,uuid,public.company_role,text),public.assign_courier(uuid,uuid),public.reassign_courier(uuid,uuid),public.deactivate_courier(uuid),public.deactivate_company_admin(uuid),public.set_courier_activity(uuid,public.courier_activity_state,text),public.set_business_order_status(uuid,public.order_status,public.non_delivery_reason,text),public.create_business_order(uuid,text,text,text,text,text,text,text,numeric,public.payment_method,public.payment_status),public.edit_business_order(uuid,text,text,text,text,text,text,text,numeric,public.payment_method,public.payment_status),public.cancel_business_order(uuid,text),public.create_personal_order(text,text,text,text,text,text,text,numeric,public.payment_method,public.payment_status),public.edit_personal_order(uuid,text,text,text,text,text,text,text,numeric,public.payment_method,public.payment_status),public.cancel_personal_order(uuid) to authenticated;
grant execute on function public.create_company_with_owner(text,text,uuid) to service_role;

-- Las mutaciones de perfil/membresía solo se exponen mediante RPC; estos
-- disparadores de defensa no deben bloquear las RPC SECURITY DEFINER.
drop trigger profiles_identity_guard on public.profiles;
drop trigger membership_guard on public.company_memberships;

commit;
