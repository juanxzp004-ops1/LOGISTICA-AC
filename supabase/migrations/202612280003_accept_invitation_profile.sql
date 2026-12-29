-- Al aceptar la invitación, guarda también nombre y teléfono en el perfil
-- (security definer). Antes, profiles.update estaba bloqueado por RLS porque el
-- usuario invitado tenía is_active=false, dejando el perfil como "Usuario".
begin;

create or replace function public.accept_my_company_invitation(p_display_name text default null, p_phone text default null)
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
  update public.profiles set
    account_type = 'business',
    is_active = true,
    display_name = coalesce(nullif(btrim(p_display_name), ''), display_name),
    phone = coalesce(nullif(btrim(p_phone), ''), phone)
   where id = v_actor;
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

commit;
