-- Distingue past_due (activa con pagos) de expired (trial sin pagos) y expone
-- la lista de trials por vencer para el recordatorio por correo.
begin;

create or replace function public.expire_trials() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  update public.company_subscriptions
  set status = 'expired', updated_at = now()
  where status = 'trialing' and current_period_end is not null and current_period_end <= now();

  update public.company_subscriptions s
  set status = 'past_due', updated_at = now()
  where s.status = 'active' and s.current_period_end is not null and s.current_period_end <= now()
    and exists (select 1 from public.billing_transactions t where t.company_id = s.company_id);

  update public.company_subscriptions s
  set status = 'expired', updated_at = now()
  where s.status = 'active' and s.current_period_end is not null and s.current_period_end <= now()
    and not exists (select 1 from public.billing_transactions t where t.company_id = s.company_id);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Trials que vencen en los próximos p_days días (para recordatorio).
create or replace function public.list_expiring_trials(p_days int default 3)
returns table (company_id uuid, company_name text, owner_email text, plan_code text, current_period_end timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, u.email, s.plan_code, s.current_period_end
  from public.company_subscriptions s
  join public.companies c on c.id = s.company_id
  join public.company_memberships m on m.company_id = c.id and m.role = 'owner' and m.is_active
  join auth.users u on u.id = m.user_id
  where s.status = 'trialing'
    and s.current_period_end is not null
    and s.current_period_end > now()
    and s.current_period_end <= now() + make_interval(days => greatest(coalesce(p_days, 3), 1));
$$;
revoke all on function public.list_expiring_trials(int) from public, anon, authenticated;
grant execute on function public.list_expiring_trials(int) to service_role;

commit;
