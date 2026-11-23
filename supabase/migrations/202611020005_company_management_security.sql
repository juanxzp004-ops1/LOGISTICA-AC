begin;

-- Las RPC administrativas solo se exponen a authenticated y aplican sus propias comprobaciones.
revoke execute on function public.create_company_invitation(text, public.company_role),
  public.accept_my_company_invitation(), public.revoke_company_invitation(uuid), public.activate_company_member(uuid)
  from public, anon;
grant execute on function public.create_company_invitation(text, public.company_role),
  public.accept_my_company_invitation(), public.revoke_company_invitation(uuid), public.activate_company_member(uuid)
  to authenticated;
revoke execute on function public.record_invitation_delivery(uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_invitation_delivery(uuid, boolean) to service_role;
revoke all on public.company_invitations, public.company_invitation_events, public.company_membership_events from anon;

-- La administración de la empresa puede consultar perfiles inactivos de su propia membresía,
-- necesarios para distinguirlos y reactivarlos. No amplía el acceso entre empresas.
create or replace function public.can_admin_read_company_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.company_memberships actor
      join public.profiles actor_profile on actor_profile.id = actor.user_id
      join public.companies c on c.id = actor.company_id
      join public.company_memberships target on target.company_id = actor.company_id
     where actor.user_id = auth.uid()
       and actor.role in ('owner', 'admin')
       and actor.is_active and actor_profile.is_active and c.status = 'active'
       and target.user_id = p_profile
  );
$$;
revoke all on function public.can_admin_read_company_profile(uuid) from public, anon;
grant execute on function public.can_admin_read_company_profile(uuid) to authenticated;
create policy profiles_admin_read_company_members on public.profiles for select to authenticated
  using (public.can_admin_read_company_profile(id));

commit;
