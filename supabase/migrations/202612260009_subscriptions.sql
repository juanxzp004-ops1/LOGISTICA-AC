-- Sistema de suscripciones y gating premium (base).
-- - company_subscriptions: plan, estado, ciclo y features habilitadas por empresa.
-- - billing_transactions: cobros/concilia ción (idempotente por transacción/evento).
-- - subscription_adjustments: auditoría de extensiones manuales.
-- - has_company_feature: helper que valida empresa activa + suscripción activa + feature.
-- - superadmin_extend_subscription: extensión manual (solo superadmin).
begin;

create table public.company_subscriptions (
  company_id uuid primary key references public.companies(id) on delete cascade,
  plan_code text not null default 'free' check (plan_code in ('free', 'pro')),
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  live_tracking boolean not null default false,
  plus_notifications boolean not null default false,
  recipient_tracking_link boolean not null default false,
  source text not null default 'manual_superadmin' check (source in ('wompi', 'manual_superadmin', 'promo')),
  provider_reference text,
  last_event_id text,
  updated_at timestamptz not null default now()
);

create table public.billing_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  provider text not null default 'wompi' check (provider in ('wompi', 'manual', 'promo')),
  provider_transaction_id text,
  event_id text,
  status text not null,
  amount numeric(12,2),
  currency text not null default 'COP',
  plan_code text,
  raw_payload jsonb,
  created_at timestamptz not null default now()
);
create unique index billing_transactions_tx_idx on public.billing_transactions(provider, provider_transaction_id)
  where provider_transaction_id is not null;
create unique index billing_transactions_event_idx on public.billing_transactions(provider, event_id)
  where event_id is not null;

create table public.subscription_adjustments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  days_added int not null check (days_added > 0),
  reason text,
  granted_by_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.company_subscriptions enable row level security;
alter table public.billing_transactions enable row level security;
alter table public.subscription_adjustments enable row level security;

-- Lectura: solo miembros de la empresa (nada de auto-activación desde el cliente).
create policy company_subscriptions_member_read on public.company_subscriptions
  for select to authenticated using (public.is_company_member(company_id));
create policy billing_transactions_member_read on public.billing_transactions
  for select to authenticated using (company_id is not null and public.is_company_member(company_id));
create policy subscription_adjustments_member_read on public.subscription_adjustments
  for select to authenticated using (public.is_company_member(company_id));

-- Sin escritura directa: solo service_role (vía RPC seguras).
revoke insert, update, delete on public.company_subscriptions from anon, authenticated;
revoke insert, update, delete on public.billing_transactions from anon, authenticated;
revoke insert, update, delete on public.subscription_adjustments from anon, authenticated;
grant select on public.company_subscriptions, public.billing_transactions, public.subscription_adjustments to authenticated;
grant select, insert, update, delete on public.company_subscriptions, public.billing_transactions, public.subscription_adjustments to service_role;

-- Helper: empresa activa + suscripción activa y vigente + feature habilitada.
create or replace function public.has_company_feature(p_company_id uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.companies c
    join public.company_subscriptions s on s.company_id = c.id
    where c.id = p_company_id
      and c.status = 'active'
      and s.status = 'active'
      and s.current_period_end is not null
      and s.current_period_end > now()
      and case p_feature
            when 'live_tracking' then s.live_tracking
            when 'plus_notifications' then s.plus_notifications
            when 'recipient_tracking_link' then s.recipient_tracking_link
            else false
          end
  );
$$;
revoke all on function public.has_company_feature(uuid, text) from public, anon;
grant execute on function public.has_company_feature(uuid, text) to authenticated, service_role;

-- Extensión manual de suscripción por el superadmin.
create or replace function public.superadmin_extend_subscription(p_company_id uuid, p_days int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_new_end timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    select role into v_role from public.platform_operators where user_id = auth.uid();
    if v_role is distinct from 'superadmin' then
      raise exception 'Acceso denegado: solo el superadministrador puede extender suscripciones' using errcode = '42501';
    end if;
  end if;
  if p_company_id is null then raise exception 'Debe indicar la empresa' using errcode = '22023'; end if;
  if p_days is null or p_days <= 0 then raise exception 'Los días a extender deben ser mayores que cero' using errcode = '22023'; end if;

  select coalesce(current_period_end, now()) into v_new_end from public.company_subscriptions where company_id = p_company_id;
  v_new_end := greatest(coalesce(v_new_end, now()), now()) + make_interval(days => p_days);

  insert into public.company_subscriptions
    (company_id, plan_code, status, current_period_start, current_period_end, source,
     live_tracking, plus_notifications, recipient_tracking_link, updated_at)
  values
    (p_company_id, 'pro', 'active', now(), v_new_end, 'manual_superadmin',
     true, true, true, now())
  on conflict (company_id) do update
    set plan_code = 'pro',
        status = 'active',
        current_period_start = coalesce(public.company_subscriptions.current_period_start, now()),
        current_period_end = excluded.current_period_end,
        source = 'manual_superadmin',
        live_tracking = true,
        plus_notifications = true,
        recipient_tracking_link = true,
        updated_at = now();

  insert into public.subscription_adjustments (company_id, days_added, reason, granted_by_profile_id)
  values (p_company_id, p_days, nullif(trim(coalesce(p_reason, '')), ''), auth.uid());
end;
$$;
revoke all on function public.superadmin_extend_subscription(uuid, int, text) from public, anon, authenticated;
grant execute on function public.superadmin_extend_subscription(uuid, int, text) to service_role;

commit;
