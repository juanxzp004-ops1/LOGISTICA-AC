-- Refuerza el Custom Access Token Hook con los datos de perfil y membresía
-- vigentes. Los claims orientan la app; RLS sigue consultando la base de datos.
begin;

create or replace function public.reject_inactive_auth_user(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_account_type text;
  v_role text;
  v_company_id uuid;
  v_company_status text;
  v_claims jsonb;
  v_logistica_claim jsonb;
begin
  begin
    v_user_id := (event->>'user_id')::uuid;
  exception when others then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'La cuenta no tiene una identidad válida'));
  end;

  select p.account_type::text
    into v_account_type
    from public.profiles as p
   where p.id = v_user_id and p.is_active;

  if v_account_type is null then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'La cuenta está inactiva o no tiene perfil'));
  end if;

  if v_account_type = 'natural_person' then
    if exists (select 1 from public.company_memberships as m where m.user_id = v_user_id) then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403, 'message', 'El perfil personal tiene una membresía empresarial inválida'));
    end if;
    v_role := 'personal';
    v_company_id := null;
  elsif v_account_type = 'business' then
    select m.role::text, m.company_id, c.status::text
      into v_role, v_company_id, v_company_status
      from public.company_memberships as m
      join public.companies as c on c.id = m.company_id
     where m.user_id = v_user_id and m.is_active;

    if v_role is null or v_company_status is distinct from 'active' then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403, 'message', 'La cuenta empresarial no tiene una empresa y membresía activas'));
    end if;
  else
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'El tipo de perfil no está autorizado'));
  end if;

  v_claims := event->'claims';
  if jsonb_typeof(v_claims) is distinct from 'object' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'La solicitud de autenticación no contiene claims válidos'));
  end if;
  if v_claims ? 'app_metadata'
     and jsonb_typeof(v_claims->'app_metadata') is distinct from 'object' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'Los metadatos de autenticación no tienen un formato válido'));
  end if;

  v_logistica_claim := jsonb_build_object(
    'profile_id', v_user_id,
    'account_type', v_account_type,
    'role', v_role,
    'company_id', v_company_id
  );
  v_claims := jsonb_set(
    v_claims,
    '{app_metadata}',
    coalesce(v_claims->'app_metadata', '{}'::jsonb) || jsonb_build_object('logistica', v_logistica_claim),
    true
  );

  return jsonb_build_object('claims', v_claims);
end;
$$;

revoke all on function public.reject_inactive_auth_user(jsonb) from public, anon, authenticated;
grant execute on function public.reject_inactive_auth_user(jsonb) to supabase_auth_admin;

commit;
