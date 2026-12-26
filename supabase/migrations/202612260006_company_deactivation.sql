-- Desactivación/activación de empresas (clientes) por el operador de plataforma.
-- Al desactivar: suspende la empresa, desactiva todas las membresías y revoca
-- las sesiones de todos sus miembros. El auth hook les muestra el mensaje de
-- contacto de soporte. Al reactivar: activa la empresa y solo al propietario.

begin;

-- Desactiva una empresa y bloquea el acceso de todos sus miembros.
create function public.deactivate_company(p_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Operación reservada al operador de plataforma' using errcode='42501';
  end if;
  update public.companies set status='suspended' where id=p_company and status='active';
  if not found then raise exception 'La empresa no está activa'; end if;
  update public.company_memberships set is_active=false where company_id=p_company and is_active;
  delete from auth.sessions where user_id in (select user_id from public.company_memberships where company_id=p_company);
end;
$$;

-- Reactiva una empresa y restablece el acceso del propietario.
-- Los administradores y domiciliarios se reactivan luego desde Equipo & Gestión.
create function public.reactivate_company(p_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Operación reservada al operador de plataforma' using errcode='42501';
  end if;
  update public.companies set status='active' where id=p_company and status in ('suspended','closed');
  if not found then raise exception 'La empresa no está suspendida ni cerrada'; end if;
  select user_id into v_owner from public.company_memberships where company_id=p_company and role='owner' limit 1;
  if v_owner is not null then
    update public.profiles set is_active=true where id=v_owner;
    update public.company_memberships set is_active=true where company_id=p_company and role='owner';
  end if;
end;
$$;

-- Auth hook: si la empresa está suspendida/cerrada, devuelve el mensaje de
-- contacto de soporte (bloquea web y app para todos los miembros).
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
    -- Empresa desactivada (suspended/closed): mensaje de soporte, incluso con membresía inactiva.
    select c.status::text
      into v_company_status
      from public.company_memberships m join public.companies c on c.id = m.company_id
     where m.user_id = v_user_id
     limit 1;
    if v_company_status in ('suspended', 'closed') then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Tu cuenta fue desactivada. Comunícate con soporte: logisticaac@gmail.com · WhatsApp 3136416813'));
    end if;
    select m.role::text, m.company_id
      into v_role, v_company_id
      from public.company_memberships m join public.companies c on c.id = m.company_id
     where m.user_id = v_user_id and m.is_active and c.status = 'active';
    if v_role is null or not v_active then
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
end;
$$;

-- Lista de clientes (todas las empresas) con datos del propietario y estado.
drop function if exists public.list_active_companies_with_owners();
create function public.list_companies_with_owners()
returns table (
  company_id uuid,
  name text,
  legal_name text,
  owner_name text,
  owner_email text,
  status public.company_status,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.legal_name, p.display_name, u.email, c.status, c.created_at
  from public.companies c
  join public.company_memberships m on m.company_id = c.id and m.role = 'owner'
  join public.profiles p on p.id = m.user_id
  join auth.users u on u.id = m.user_id
  order by (c.status = 'active') desc, c.created_at desc;
$$;
revoke all on function public.list_companies_with_owners() from public, anon, authenticated;
grant execute on function public.list_companies_with_owners() to service_role;
revoke all on function public.deactivate_company(uuid) from public, anon, authenticated;
grant execute on function public.deactivate_company(uuid) to service_role;
revoke all on function public.reactivate_company(uuid) from public, anon, authenticated;
grant execute on function public.reactivate_company(uuid) to service_role;

commit;
