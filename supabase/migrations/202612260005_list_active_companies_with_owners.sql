-- Lista de clientes (empresas activas) con los datos de su propietario.
-- Solo service_role puede ejecutarla (la página de Clientes es de operador).
begin;

create or replace function public.list_active_companies_with_owners()
returns table (
  company_id uuid,
  name text,
  legal_name text,
  owner_name text,
  owner_email text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.legal_name, p.display_name, u.email, c.created_at
  from public.companies c
  join public.company_memberships m on m.company_id = c.id and m.role = 'owner' and m.is_active
  join public.profiles p on p.id = m.user_id and p.is_active
  join auth.users u on u.id = m.user_id
  where c.status = 'active'
  order by c.created_at desc;
$$;
revoke all on function public.list_active_companies_with_owners() from public, anon, authenticated;
grant execute on function public.list_active_companies_with_owners() to service_role;

commit;
