# Notificaciones push (Expo Push + webhook de Supabase)

Estado: **avisos de asignación y cambios de estado implementados y probados** (2026-12-15/16); limpieza automática de tokens obsoletos implementada y verificada. El aviso al **cliente final** no está implementado porque el modelo actual no tiene cuenta/token de cliente (ver “Avisos al cliente final”).

Historial verificado:
- La prueba original de asignación llegó al teléfono real del propietario (confirmado; ver [`apk-android.md`](apk-android.md) y [`despliegue-amplify.md`](despliegue-amplify.md)).
- En la prueba de cambios de estado los tickets de Expo se aceptaron, pero al revisar los recibos Expo informó `DeviceNotRegistered` (“The recipient device is not registered with FCM”) para el token entonces registrado: el token había quedado obsoleto. La limpieza automática lo eliminó (comportamiento correcto). Para volver a recibir push hay que instalar la APK universal e iniciar sesión; la app registra un token nuevo.

## Arquitectura

```
Web /panel/pedidos
  ├─ asigna un pedido ──INSERT business_order_assignments
  │                         └─ trigger push_assignment_webhook (pg_net) ─┐
  ├─ edita / cancela / reasigna ──INSERT business_order_events           │
  │                         └─ trigger push_order_event_webhook (pg_net) ─┤
  │                                                                       ▼
  │                                          app_private.push_webhook_config
  │                                          (url, receipts_url, secreto)
  │                                                                       │ POST x-push-secret
  │                                                                       ▼
  │                                     Edge Function push-notify ──► Expo Push API
  │                                           │ tickets ok                  │
  │                                           ▼                             ▼
  │                                   public.push_tickets         Dispositivo del domiciliario
  │                                           ▲
  │             pg_cron cada 10 min (pg_net) ─┘
  │             └─► Edge Function push-receipts
  │                    ├─ recibo ok → marca el ticket
  │                    └─ DeviceNotRegistered / InvalidCredentials
  │                         → borra el token de public.push_tokens
  └─ /api/push/notify en Amplify: valida secreto y reenvía a push-notify
```

- **Token del dispositivo**: la app móvil pide permiso, obtiene el Expo Push Token con el `projectId` de EAS y lo registra con la RPC `register_push_token`; al cerrar sesión lo elimina con `unregister_push_token`. Tabla `public.push_tokens` (migración `202612140001_push_tokens.sql`). Requiere APK instalada en un teléfono real con Google Play Services; en el emulador AOSP sin Play no hay token.
- **Disparadores de pedidos**:
  - `push_assignment_webhook` (migración `202612150001`) → `INSERT` en `business_order_assignments` → **“Nuevo pedido asignado”**.
  - `push_order_event_webhook` (migración `202612150002`) → `INSERT` en `business_order_events`:
    - `event_type = 'cancelled'` → **“Pedido cancelado”** al domiciliario con asignación activa.
    - `event_type = 'edited'` → **“Pedido actualizado”** al domiciliario con asignación activa (incluye los datos nuevos).
    - `event_type = 'unassigned'` con `details.reason = 'reassigned'` → **“Pedido reasignado”** al domiciliario anterior.
  - Los demás eventos (`created`, `assigned`, `status_changed`, `reassigned`, `unassigned` por baja de domiciliario) no generan push: el nuevo domiciliario ya recibe “Nuevo pedido asignado” y los cambios de estado los provoca el propio domiciliario.
  - Todos los triggers son **best-effort**: un fallo del webhook nunca revierte la asignación, edición, reasignación o cancelación.
- **Receptor de producción**: Edge Function `supabase/functions/push-notify/index.ts`, desplegada con `verify_jwt = false` y protegida con `x-push-secret`. Valida el evento, perfil activo, pedido/empresa y tokens; envía a Expo en lotes de 100; devuelve el detalle de tickets y borra de inmediato los tokens rechazados en el ticket (`DeviceNotRegistered` / `InvalidCredentials`). Guarda los tickets `ok` en `public.push_tickets`.
- **Limpieza diferida**: Edge Function `supabase/functions/push-receipts/index.ts` revisa los tickets pendientes con `getReceipts` de Expo, marca su estado y borra de `push_tokens` los que Expo reporta como `DeviceNotRegistered` o `InvalidCredentials`. `pg_cron` la invoca cada 10 minutos mediante `pg_net` (migración `202612150003`). Los tickets de más de 30 días se purgan; los recibos ausentes tras 24 h se marcan `missing`.
- **Receptor alterno**: `apps/web/src/app/api/push/notify/route.ts` valida el secreto y **reenvía a la Edge Function** (no duplica lógica), por lo que soporta todos los eventos y la limpieza. Requiere la Edge Function desplegada. Hoy el webhook apunta directamente a la Edge Function.

## Configuración

### 1. Secreto compartido

`PUSH_WEBHOOK_SECRET` debe ser **el mismo** en:

1. `apps/web/.env.local` (local) y en Amplify, entornos `production` y `preview` (guardado como **secreto** de Amplify).
2. Secretos de Supabase Edge Functions: `npx supabase secrets set PUSH_WEBHOOK_SECRET=<secreto> --project-ref <ref>`.
3. La fila de configuración del webhook (`secret`).

También debe configurarse `receipts_url` en esa fila para que `pg_cron` llame a `push-receipts` con el mismo secreto.

En Amplify, `PUSH_WEBHOOK_SECRET` y `SUPABASE_SERVICE_ROLE_KEY` se guardan como secretos (`var list` los muestra como `******`); los cambios de variables aplican en el siguiente despliegue. Genera un valor aleatorio (p. ej. `openssl rand -hex 32`); no lo guardes en Git. `.env.example` solo contiene un marcador.

### 2. Configuración del webhook en base de datos

Aplica las migraciones y escribe URL, secreto y URL de recibos con SQL de administración (no se versionan):

```sql
update app_private.push_webhook_config
   set url = 'https://<project-ref>.supabase.co/functions/v1/push-notify',
       receipts_url = 'https://<project-ref>.supabase.co/functions/v1/push-receipts',
       secret = '<PUSH_WEBHOOK_SECRET>',
       enabled = true,
       updated_at = now()
 where id = 1;
```

La tabla está en `app_private`, sin permisos para `anon`/`authenticated`. Para desactivar temporalmente los webhooks: `update app_private.push_webhook_config set enabled = false where id = 1;` (los tickets pendientes los seguirá revisando el cron mientras `receipts_url` y `secret` estén definidos).

### 3. Edge Functions

```bash
npx supabase functions deploy push-notify push-receipts --project-ref <ref> --use-api --no-verify-jwt
npx supabase secrets set PUSH_WEBHOOK_SECRET=<secreto> --project-ref <ref>
```

`[functions.push-notify]` y `[functions.push-receipts]` tienen `verify_jwt = false` versionado en `supabase/config.toml`. Ambas usan `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (secretos por defecto de Edge Functions). Logs en el Dashboard de Supabase → Edge Functions.

### 4. Cron de recibos

La migración `202612150003_push_ticket_cleanup.sql` instala `pg_cron` y agenda `push-receipts-check` (`*/10 * * * *`) llamando a `app_private.enqueue_push_receipts_check()`, que lee `receipts_url`/`secret` y encola la petición con `pg_net`. Verificación:

```sql
select jobname, schedule, command, active from cron.job where jobname = 'push-receipts-check';
select status, start_time, return_message from cron.job_run_details order by start_time desc limit 5;
```

### 5. Webhook apuntando a Amplify (alternativa)

```sql
update app_private.push_webhook_config
   set url = 'https://logistica-ac.amplify.app/api/push/notify', updated_at = now()
 where id = 1;
```

El Route Handler de Amplify valida `x-push-secret` y reenvía a la Edge Function; **la Edge Function debe seguir desplegada**. El payload de asignaciones conserva la forma estándar de Database Webhooks; los eventos usan `table: "business_order_events"` con `event_kind`, `order` y `recipient_user_id`.

## Verificación y pruebas

Requisitos: APK instalada en teléfono real con Google Play Services, sesión de domiciliario iniciada y permiso de notificaciones. Debe existir una fila en `public.push_tokens`.

1. **Nuevo pedido**: crea un pedido en `/panel/pedidos` y asígnalo. El webhook responde `200` con `kind: "assignment"`, `sent ≥ 1`, `ticketErrors: 0` y ticket `ok`.
2. **Edición**: edita el pedido abierto (dirección, indicaciones, etc.) y guarda. Llega **“Pedido actualizado”**; `net._http_response` muestra `kind: "order_updated"`.
3. **Reasignación**: reasigna el pedido pendiente a otro domiciliario. El domiciliario anterior recibe **“Pedido reasignado”** (`kind: "order_reassigned"`) y el nuevo recibe **“Nuevo pedido asignado”** (`kind: "assignment"`).
4. **Cancelación**: cancela el pedido desde administración. El domiciliario asignado recibe **“Pedido cancelado”** (`kind: "order_cancelled"`).
5. **Tickets y recibos**:

   ```sql
   select id, status_code, content, created from net._http_response order by id desc limit 10;
   select kind, ticket_status, checked_at, receipt_status, receipt_error from public.push_tickets order by created_at desc;
   select expo_push_token, updated_at from public.push_tokens;
   ```

   - Un token falso produce ticket `error` con `DeviceNotRegistered` y se borra en el acto (`tokensRemoved: 1`).
   - En la revisión de recibos, si Expo responde `DeviceNotRegistered`/`InvalidCredentials`, `push-receipts` borra el token y actualiza el ticket.
   - Un token vivo debe permanecer en `push_tokens` y su ticket quedar con `receipt_status = 'ok'`.

### Resultados de la corrida del 2026-12-15/16

Pedido temporal **“PUSH CAMBIOS E2E”** (creado, editado, reasignado al mismo domiciliario y cancelado; eliminado al terminar):

- Asignación con token real + token falso: `kind: "assignment"`, `sent: 2`, `ticketErrors: 1`, `tokensRemoved: 1`; el token falso (`DeviceNotRegistered`) se borró y el real permaneció.
- Edición: `kind: "order_updated"`, `sent: 1`, `ticketErrors: 0`.
- Reasignación: `kind: "order_reassigned"` + `kind: "assignment"`, ambos `sent: 1`, `ticketErrors: 0`.
- Cancelación: `kind: "order_cancelled"`, `sent: 1`, `ticketErrors: 0`; asignación cerrada.
- Revisión de recibos (`push-receipts` invocada con el secreto): 5 tickets revisados; Expo devolvió **`DeviceNotRegistered` (“The recipient device is not registered with FCM”)** para el token real → `tokensRemoved: 5`; el token obsoleto quedó fuera de `push_tokens` (0 tokens al final de la prueba). Esto valida la limpieza por recibo; para volver a recibir push hay que registrar un token nuevo iniciando sesión con la APK universal.
- La prueba de entrega real anterior (pedido “PUSH E2E” y prueba directa) sí llegó al teléfono y sus recibos fueron `ok`; el token se volvió obsoleto después.
- Pruebas de autorización: sin secreto → `401`; tabla incorrecta → `{"ok":true,"skipped":"other_table"}`; membresía real + pedido inexistente → `order_not_found` (también desde `/api/push/notify` en Amplify).
- No se probó la limpieza de un recibo con error en vivo sin un token realmente caducado; el caso se presentó de forma natural con el token real (FCM lo había dado de baja) y se comportó como se esperaba.
- **Cron de recibos**: el job `push-receipts-check` se ejecutó a las 03:40 UTC con estado `succeeded`; `net._http_response` registró `200` con `{"ok":true,"pending":0,"eligible":0,"checked":0,"tokensRemoved":0}` (los tickets ya se habían revisado manualmente).
- **Route Handler en Amplify tras el despliegue** (`5a3658e`, deployment `zpeia2swhb`): sin secreto → `401`; con secreto y tabla incorrecta → `{"ok":true,"skipped":"other_table"}`; con secreto y evento `order_cancelled` para un pedido inexistente → `{"ok":true,"skipped":"order_not_found"}` (confirma que el proxy y la rama de eventos funcionan en producción).
- **Estado final de la corrida**: 12 pedidos (11 pendientes, 1 entregado), `push_tokens` = 0 (token obsoleto limpiado; se registrará uno nuevo al iniciar sesión con la APK universal), `push_tickets` = 0 (tickets de prueba eliminados), triggers de asignación/eventos y cron activos.

## Avisos al cliente final

Hoy **no se notifica al cliente final** por push:

- Los pedidos empresariales (`business_orders`) guardan solo `customer_name` y `customer_phone`; no existe usuario/cuenta del cliente ni token push asociado.
- Los pedidos personales (`personal_orders`) pertenecen a una persona natural (`customer_user_id`) que los crea, edita y cancela ella misma; no tienen flujo de domiciliario ni cambios de estado por terceros, así que no hay un evento útil que notificarle.
- Los propietarios/administradores usan la web; la app móvil no permite su acceso y no registran tokens push. Ellos ven el estado y el historial en el Dashboard y en `/panel/pedidos`.

Para avisar al cliente final habría que elegir un canal: SMS/WhatsApp (proveedor tipo Twilio/Meta), email (Resend/SES/SMTP) o crear cuentas de cliente con la app y registrar tokens. Es una decisión de producto/proveedor pendiente; no se implementó para no simular un canal inexistente.

## Límites y operación

- Push solo para **domiciliarios** (asignación, cancelación, actualización, reasignación). No hay push al cliente final ni a administradores.
- El trigger no reintenta; la respuesta HTTP queda en `net._http_response`. Si el teléfono está apagado/sin red, FCM/Expo pueden descartar el mensaje.
- La limpieza de tokens es automática en dos momentos: error de ticket (inmediato) y error de recibo (cron cada 10 min). No se purgan tokens por antigüedad sin error de Expo.
- No hay APNs/iOS configurado; la app es Android. Si se activa “Push security” en Expo, hay que definir `EXPO_ACCESS_TOKEN` y enviarlo en `Authorization` a `exp.host` (hoy no se envía).
- El secreto viaja como `x-push-secret`; las Edge Functions se publican sin JWT pero rechazan peticiones sin secreto (401). Rótalo en `.env.local`, Amplify, secretos de Supabase y configuración del webhook si se filtra.
- `pg_net` encola las peticiones de forma asíncrona; las operaciones del pedido pueden confirmarse antes de que termine el envío.
