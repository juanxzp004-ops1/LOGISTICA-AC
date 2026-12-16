-- Limpieza automática de tokens push obsoletos.
--
-- 1. push_tickets guarda los tickets 'ok' devueltos por Expo Push al enviar.
--    La Edge Function push-receipts los consulta después con getReceipts y, si
--    Expo informa DeviceNotRegistered / InvalidCredentials, borra el token de
--    push_tokens. Los errores que Expo devuelve en el propio ticket se limpian
--    de inmediato en push-notify.
-- 2. pg_cron encola cada 10 minutos una llamada a push-receipts a través de
--    pg_net, con el mismo x-push-secret del webhook.
-- 3. app_private.push_webhook_config.receipts_url se configura por SQL de
--    administración (no se guarda en la migración):
--
--      update app_private.push_webhook_config
--         set receipts_url = 'https://<project-ref>.supabase.co/functions/v1/push-receipts',
--             updated_at = now()
--       where id = 1;
--
-- Los tickets con más de 30 días se eliminan; los recibos que Expo no devuelve
-- en 24 h se marcan como 'missing' para no reintentar indefinidamente.

begin;

create table if not exists public.push_tickets (
  expo_ticket_id text primary key,
  expo_push_token text not null,
  user_id uuid references public.profiles(id) on delete set null,
  order_id uuid,
  kind text not null,
  ticket_status text not null default 'ok',
  ticket_error text,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  receipt_status text,
  receipt_error text,
  receipt_message text
);

create index if not exists push_tickets_pending_idx
  on public.push_tickets (ticket_status, checked_at, created_at);

alter table public.push_tickets enable row level security;
revoke all on public.push_tickets from public, anon, authenticated;
grant select, insert, update, delete on public.push_tickets to service_role;

alter table app_private.push_webhook_config
  add column if not exists receipts_url text not null default '';

create or replace function app_private.enqueue_push_receipts_check()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg app_private.push_webhook_config%rowtype;
begin
  select * into cfg from app_private.push_webhook_config where id = 1;
  if not found or cfg.receipts_url = '' or cfg.secret = '' then
    return;
  end if;

  begin
    perform net.http_post(
      url := cfg.receipts_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', cfg.secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  exception when others then
    null;
  end;
end;
$$;

revoke all on function app_private.enqueue_push_receipts_check() from public, anon, authenticated;

create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'push-receipts-check') then
    perform cron.unschedule('push-receipts-check');
  end if;
  perform cron.schedule(
    'push-receipts-check',
    '*/10 * * * *',
    'select app_private.enqueue_push_receipts_check()'
  );
end;
$$;

commit;
