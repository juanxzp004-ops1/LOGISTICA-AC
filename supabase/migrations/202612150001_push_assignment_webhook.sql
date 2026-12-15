-- Webhook de asignaciones para notificaciones push.
--
-- Flujo: al insertar una asignación en business_order_assignments, un trigger
-- llama de forma asíncrona (pg_net) al endpoint configurado en
-- app_private.push_webhook_config, con el header x-push-secret. El endpoint
-- (Edge Function push-notify o /api/push/notify en el sitio web) valida el
-- secreto y envía el push Expo al domiciliario.
--
-- La configuración (URL y secreto) NO se guarda en esta migración: después de
-- aplicarla hay que escribirla con SQL de administración:
--
--   update app_private.push_webhook_config
--      set url = 'https://<project-ref>.supabase.co/functions/v1/push-notify',
--          secret = '<PUSH_WEBHOOK_SECRET>',
--          enabled = true,
--          updated_at = now()
--    where id = 1;
--
-- El push es best-effort: si el webhook falla o no está configurado, la
-- asignación del pedido nunca se bloquea.

begin;

create extension if not exists pg_net;

create schema if not exists app_private;
revoke all on schema app_private from public;
revoke all on schema app_private from anon, authenticated;

create table if not exists app_private.push_webhook_config (
  id integer primary key default 1 check (id = 1),
  url text not null default '',
  secret text not null default '',
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

revoke all on table app_private.push_webhook_config from public, anon, authenticated;

insert into app_private.push_webhook_config (id)
values (1)
on conflict (id) do nothing;

create or replace function app_private.notify_assignment_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg app_private.push_webhook_config%rowtype;
begin
  select * into cfg from app_private.push_webhook_config where id = 1;
  if not found or not cfg.enabled or cfg.url = '' or cfg.secret = '' then
    return new;
  end if;

  begin
    perform net.http_post(
      url := cfg.url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', cfg.secret
      ),
      body := jsonb_build_object(
        'type', 'INSERT',
        'table', 'business_order_assignments',
        'schema', 'public',
        'record', to_jsonb(new),
        'old_record', null
      ),
      timeout_milliseconds := 5000
    );
  exception when others then
    -- Un fallo del webhook nunca debe revertir la asignación.
    null;
  end;

  return new;
end;
$$;

revoke all on function app_private.notify_assignment_push() from public, anon, authenticated;

drop trigger if exists push_assignment_webhook on public.business_order_assignments;
create trigger push_assignment_webhook
after insert on public.business_order_assignments
for each row execute function app_private.notify_assignment_push();

commit;
