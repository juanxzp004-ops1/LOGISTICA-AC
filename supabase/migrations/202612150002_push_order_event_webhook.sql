-- Webhook de eventos de pedidos para avisos push al domiciliario.
--
-- Además de "nuevo pedido asignado" (trigger sobre business_order_assignments),
-- el domiciliario recibe avisos cuando un pedido que tiene asignado:
--   * se cancela por administración  -> event_type 'cancelled'      -> order_cancelled
--   * se edita por administración    -> event_type 'edited'         -> order_updated
--   * se reasigna a otro domiciliario -> event_type 'unassigned' con
--     details.reason = 'reassigned'                                 -> order_reassigned
--
-- En 'cancelled' y 'edited' la asignación activa aún existe cuando el trigger
-- se ejecuta (el RPC set_business_order_status inserta el evento antes de cerrar
-- la asignación). En 'unassigned' la asignación vieja ya terminó, así que el
-- destinatario se toma de details.courier_membership_id.
--
-- El push sigue siendo best-effort: cualquier fallo del webhook se ignora y
-- nunca revierte la operación del pedido.

begin;

create or replace function app_private.notify_order_event_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg app_private.push_webhook_config%rowtype;
  v_kind text;
  v_membership uuid;
  v_recipient uuid;
  v_order jsonb;
begin
  select * into cfg from app_private.push_webhook_config where id = 1;
  if not found or not cfg.enabled or cfg.url = '' or cfg.secret = '' then
    return new;
  end if;

  if new.event_type = 'cancelled' then
    v_kind := 'order_cancelled';
    select a.courier_membership_id into v_membership
      from public.business_order_assignments a
     where a.order_id = new.order_id and a.ended_at is null
     limit 1;
  elsif new.event_type = 'edited' then
    v_kind := 'order_updated';
    select a.courier_membership_id into v_membership
      from public.business_order_assignments a
     where a.order_id = new.order_id and a.ended_at is null
     limit 1;
  elsif new.event_type = 'unassigned'
        and coalesce(new.details->>'reason', '') = 'reassigned' then
    v_kind := 'order_reassigned';
    v_membership := nullif(new.details->>'courier_membership_id', '')::uuid;
  else
    return new;
  end if;

  if v_membership is null then
    return new;
  end if;

  select m.user_id into v_recipient
    from public.company_memberships m
   where m.id = v_membership;
  if v_recipient is null then
    return new;
  end if;

  select jsonb_build_object(
           'id', o.id,
           'company_id', o.company_id,
           'customer_name', o.customer_name,
           'address', o.address,
           'neighborhood', o.neighborhood,
           'city', o.city,
           'status', o.status
         )
    into v_order
    from public.business_orders o
   where o.id = new.order_id;
  if v_order is null then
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
        'table', 'business_order_events',
        'schema', 'public',
        'record', to_jsonb(new),
        'order', v_order,
        'event_kind', v_kind,
        'recipient_user_id', v_recipient
      ),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Un fallo del webhook nunca debe revertir la operación del pedido.
    null;
  end;

  return new;
end;
$$;

revoke all on function app_private.notify_order_event_push() from public, anon, authenticated;

drop trigger if exists push_order_event_webhook on public.business_order_events;
create trigger push_order_event_webhook
after insert on public.business_order_events
for each row execute function app_private.notify_order_event_push();

commit;
