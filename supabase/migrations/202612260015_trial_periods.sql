-- Periodo de prueba: basic = 1 mes, pro = 2 meses (free = 0).
-- Al comprar (Wompi) o inyectar (superadmin) un plan, el ciclo incluye el trial.
begin;

create or replace function public.plan_trial_days(p_plan_code text) returns int
language sql stable as $$
  select case p_plan_code when 'basic' then 30 when 'pro' then 60 else 0 end;
$$;
revoke all on function public.plan_trial_days(text) from public, anon;
grant execute on function public.plan_trial_days(text) to authenticated, service_role;

-- Wompi (pago): trial + 30 días pagados, con límites y features del plan.
create or replace function public.wompi_activate_subscription(
  p_company_id uuid, p_plan_code text, p_provider_transaction_id text, p_event_id text, p_amount numeric
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_new_end timestamptz;
  v_inserted int;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Acceso denegado' using errcode='42501'; end if;

  insert into public.billing_transactions
    (company_id, provider, provider_transaction_id, event_id, status, amount, currency, plan_code)
  values (p_company_id, 'wompi', p_provider_transaction_id, p_event_id, 'APPROVED', p_amount, 'COP', p_plan_code)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return 'duplicate'; end if;

  select coalesce(current_period_end, now()) into v_new_end from public.company_subscriptions where company_id = p_company_id;
  v_new_end := greatest(coalesce(v_new_end, now()), now()) + make_interval(days => public.plan_trial_days(p_plan_code) + 30);

  insert into public.company_subscriptions
    (company_id, plan_code, status, current_period_start, current_period_end, source,
     live_tracking, plus_notifications, recipient_tracking_link, max_orders_per_month, max_admins, max_couriers, provider_reference, last_event_id, updated_at)
  values (
    p_company_id, p_plan_code, 'active', now(), v_new_end, 'wompi',
    p_plan_code in ('basic','pro'), p_plan_code = 'pro', p_plan_code = 'pro',
    case p_plan_code when 'free' then 60 when 'basic' then 100 else null end,
    case p_plan_code when 'free' then 1 when 'basic' then 2 else 10 end,
    case p_plan_code when 'free' then 1 when 'basic' then 3 else 10 end,
    p_provider_transaction_id, p_event_id, now()
  )
  on conflict (company_id) do update
    set plan_code = excluded.plan_code, status = 'active',
        current_period_start = coalesce(public.company_subscriptions.current_period_start, now()),
        current_period_end = excluded.current_period_end, source = 'wompi',
        live_tracking = excluded.live_tracking, plus_notifications = excluded.plus_notifications,
        recipient_tracking_link = excluded.recipient_tracking_link,
        max_orders_per_month = excluded.max_orders_per_month,
        max_admins = excluded.max_admins, max_couriers = excluded.max_couriers,
        provider_reference = excluded.provider_reference, last_event_id = excluded.last_event_id,
        updated_at = now();

  return 'activated';
end;
$$;

-- Superadmin (manual): periodo de prueba + días extra, con límites y features.
create or replace function public.superadmin_set_plan(p_company uuid, p_plan_code text, p_days int default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare v_role text; v_end timestamptz; v_days int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    select role into v_role from public.platform_operators where user_id = auth.uid();
    if v_role is distinct from 'superadmin' then raise exception 'Acceso denegado: solo el superadministrador puede cambiar el plan' using errcode = '42501'; end if;
  end if;
  if p_plan_code not in ('free','basic','pro') then raise exception 'Plan no válido' using errcode = '22023'; end if;

  v_days := public.plan_trial_days(p_plan_code) + greatest(coalesce(p_days, 0), 0);
  select greatest(coalesce(current_period_end, now()), now()) + make_interval(days => v_days)
    into v_end from public.company_subscriptions where company_id = p_company;
  if v_end is null then v_end := now() + make_interval(days => v_days); end if;

  insert into public.company_subscriptions
    (company_id, plan_code, status, current_period_start, current_period_end, source,
     live_tracking, plus_notifications, recipient_tracking_link, max_orders_per_month, max_admins, max_couriers, updated_at)
  values (
    p_company, p_plan_code, 'trialing', now(), v_end, 'manual_superadmin',
    p_plan_code in ('basic','pro'), p_plan_code = 'pro', p_plan_code = 'pro',
    case p_plan_code when 'free' then 60 when 'basic' then 100 else null end,
    case p_plan_code when 'free' then 1 when 'basic' then 2 else 10 end,
    case p_plan_code when 'free' then 1 when 'basic' then 3 else 10 end,
    now()
  )
  on conflict (company_id) do update
    set plan_code = excluded.plan_code, status = 'trialing',
        current_period_start = coalesce(public.company_subscriptions.current_period_start, now()),
        current_period_end = excluded.current_period_end, source = 'manual_superadmin',
        live_tracking = excluded.live_tracking, plus_notifications = excluded.plus_notifications,
        recipient_tracking_link = excluded.recipient_tracking_link,
        max_orders_per_month = excluded.max_orders_per_month,
        max_admins = excluded.max_admins, max_couriers = excluded.max_couriers,
        updated_at = now();

  insert into public.subscription_adjustments (company_id, days_added, reason, granted_by_profile_id)
  values (p_company, greatest(coalesce(p_days, 0), 0), 'set_plan:' || p_plan_code, auth.uid());
end;
$$;

commit;
