-- Activación de suscripción desde Wompi (idempotente).
begin;

create or replace function public.wompi_activate_subscription(
  p_company_id uuid, p_plan_code text, p_provider_transaction_id text, p_event_id text, p_amount numeric
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_new_end timestamptz;
  v_inserted int;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Acceso denegado' using errcode='42501'; end if;

  -- Idempotencia: si la transacción/evento ya existe, no se procesa de nuevo.
  insert into public.billing_transactions
    (company_id, provider, provider_transaction_id, event_id, status, amount, currency, plan_code)
  values
    (p_company_id, 'wompi', p_provider_transaction_id, p_event_id, 'APPROVED', p_amount, 'COP', p_plan_code)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return 'duplicate';
  end if;

  -- Extiende el ciclo desde GREATEST(current_period_end, now()) y habilita features.
  select coalesce(current_period_end, now()) into v_new_end from public.company_subscriptions where company_id = p_company_id;
  v_new_end := greatest(coalesce(v_new_end, now()), now()) + interval '30 days';

  insert into public.company_subscriptions
    (company_id, plan_code, status, current_period_start, current_period_end, source,
     live_tracking, plus_notifications, recipient_tracking_link, provider_reference, last_event_id, updated_at)
  values
    (p_company_id, p_plan_code, 'active', now(), v_new_end, 'wompi',
     true, true, true, p_provider_transaction_id, p_event_id, now())
  on conflict (company_id) do update
    set plan_code = excluded.plan_code,
        status = 'active',
        current_period_start = coalesce(public.company_subscriptions.current_period_start, now()),
        current_period_end = excluded.current_period_end,
        source = 'wompi',
        live_tracking = true,
        plus_notifications = true,
        recipient_tracking_link = true,
        provider_reference = excluded.provider_reference,
        last_event_id = excluded.last_event_id,
        updated_at = now();

  return 'activated';
end;
$$;
revoke all on function public.wompi_activate_subscription(uuid, text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.wompi_activate_subscription(uuid, text, text, text, numeric) to service_role;

commit;
