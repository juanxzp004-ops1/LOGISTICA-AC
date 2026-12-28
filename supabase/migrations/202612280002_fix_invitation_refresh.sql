-- Permite que un domiciliario con invitación en proceso (logistica_invitation_setup=true)
-- pueda refrescar su token (método refresh_token) mientras completa su registro.
-- Antes, el refresh era rechazado y la pantalla quedaba en "Validando enlace…".
begin;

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
  v_setup boolean := false;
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
         and c.status = 'active' and v_method in ('invite', 'magiclink', 'otp')
    ) into v_pending_invite;
    select coalesce((select u.raw_user_meta_data->>'logistica_invitation_setup' from auth.users u where u.id = v_user_id), '') = 'true'
      into v_setup;
    if not v_pending_invite and not v_setup then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'La cuenta está inactiva o no tiene perfil'));
    end if;
  end if;

  if v_account_type = 'natural_person' then
    if exists (select 1 from public.company_memberships m where m.user_id = v_user_id) then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'El perfil personal tiene una membresía empresarial inválida'));
    end if;
    v_role := 'personal'; v_company_id := null;
  elsif v_account_type = 'business' then
    select c.status::text
      into v_company_status
      from public.company_memberships m join public.companies c on c.id = m.company_id
     where m.user_id = v_user_id
     limit 1;
    if v_company_status in ('suspended', 'closed') then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'El perfil requiere validación para continuar. Comunícate con soporte: logisticaac@gmail.com · WhatsApp 3136416813'));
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

commit;
