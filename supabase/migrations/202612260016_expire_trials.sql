-- Expiración automática de suscripciones vencidas (diaria vía pg_cron).
begin;

create or replace function public.expire_trials() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  update public.company_subscriptions
  set status = 'expired', updated_at = now()
  where status in ('trialing', 'active')
    and current_period_end is not null
    and current_period_end <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.expire_trials() from public, anon, authenticated;
grant execute on function public.expire_trials() to service_role;

-- Programa la expiración diaria (idempotente). 00:00 UTC.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'expire-subscriptions-daily') then
    perform cron.unschedule('expire-subscriptions-daily');
  end if;
  perform cron.schedule('expire-subscriptions-daily', '0 0 * * *', 'select public.expire_trials();');
end;
$$;

commit;
