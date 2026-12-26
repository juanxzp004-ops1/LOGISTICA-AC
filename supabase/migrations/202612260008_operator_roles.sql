-- Control de acceso de dos niveles: superadmin vs operador.
-- - superadmin: gestiona operadores Y clientes.
-- - operator:  gestiona clientes, pero NO puede gestionar operadores.
-- La autorización estricta de superadmin se valida en la ruta (service_role).
begin;

alter table public.platform_operators
  add column if not exists role text not null default 'operator'
  check (role in ('superadmin', 'operator'));

-- El operador inicial (dueño de la plataforma) es superadmin.
update public.platform_operators set role = 'superadmin'
 where user_id in (select id from auth.users where lower(email) = lower('juanxzp004@gmail.com'));

-- Lista operadores con correo y nombre (solo service_role).
create function public.list_platform_operators()
returns table (user_id uuid, email text, display_name text, role text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.user_id, u.email, p.display_name, o.role, o.created_at
  from public.platform_operators o
  join auth.users u on u.id = o.user_id
  join public.profiles p on p.id = o.user_id
  order by o.created_at asc;
$$;

-- Agrega un operador. Idempotente: si ya existe no cambia su rol.
create function public.add_platform_operator(p_email text, p_granted_by uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Acceso denegado' using errcode='42501'; end if;
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
  if v_user is null then raise exception 'No existe una cuenta con ese correo'; end if;
  insert into public.platform_operators (user_id, granted_by, role) values (v_user, p_granted_by, 'operator')
  on conflict (user_id) do nothing;
  return v_user;
end;
$$;

-- Elimina un operador (nunca al superadmin).
create function public.remove_platform_operator(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Acceso denegado' using errcode='42501'; end if;
  delete from public.platform_operators where user_id = p_user and role = 'operator';
end;
$$;

revoke all on function public.list_platform_operators() from public, anon, authenticated;
grant execute on function public.list_platform_operators() to service_role;
revoke all on function public.add_platform_operator(text, uuid) from public, anon, authenticated;
grant execute on function public.add_platform_operator(text, uuid) to service_role;
revoke all on function public.remove_platform_operator(uuid) from public, anon, authenticated;
grant execute on function public.remove_platform_operator(uuid) to service_role;

commit;
