-- Evita la recursión entre la política de perfiles y la política de membresías.
-- La función solo responde si el usuario actual administra una empresa que
-- comparte una membresía activa con el perfil consultado.
begin;

create or replace function public.can_admin_read_profile(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_memberships actor_membership
    join public.company_memberships target_membership
      on target_membership.company_id = actor_membership.company_id
    join public.profiles actor_profile
      on actor_profile.id = actor_membership.user_id
    join public.profiles target_profile
      on target_profile.id = target_membership.user_id
    join public.companies company
      on company.id = actor_membership.company_id
    where actor_membership.user_id = auth.uid()
      and actor_membership.role in ('owner', 'admin')
      and actor_membership.is_active
      and actor_profile.is_active
      and target_membership.user_id = p_profile
      and target_membership.is_active
      and target_profile.is_active
      and company.status = 'active'
  );
$$;

revoke all on function public.can_admin_read_profile(uuid) from public, anon;
grant execute on function public.can_admin_read_profile(uuid) to authenticated;

drop policy profiles_read_self_or_company_admin on public.profiles;
create policy profiles_read_self_or_company_admin
  on public.profiles
  for select
  to authenticated
  using ((id = auth.uid() and is_active) or public.can_admin_read_profile(id));

commit;
