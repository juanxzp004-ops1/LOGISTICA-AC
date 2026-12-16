# Notificaciones push (Expo Push + webhook de Supabase)

Estado: **flujo verificado y confirmado en teléfono real** el 2026-12-15 (asignación creada desde la web → webhook de Supabase → Edge Function → Expo Push → recibo `ok` de Expo → notificación visible en el dispositivo). El propietario confirmó que llegaron la prueba directa y la notificación “Nuevo pedido asignado · PUSH E2E”. El APK para teléfonos reales es [`apps/mobile/dist/LogisticaAC-0.1.0-preview-universal.apk`](../apps/mobile/dist/LogisticaAC-0.1.0-preview-universal.apk) (arm64-v8a + x86_64; ignorado por Git, firmado con debug; ver [`apk-android.md`](apk-android.md)). La web pública está desplegada en Amplify: https://logistica-ac.amplify.app (ver [`despliegue-amplify.md`](despliegue-amplify.md)).

## Arquitectura

```
Web /panel/pedidos ──asigna──▶ public.business_order_assignments (INSERT)
                                      │
                                      ▼ trigger push_assignment_webhook (pg_net)
                            app_private.push_webhook_config (url + secreto)
                                      │ POST x-push-secret
                                      ▼
                     Edge Function push-notify  (o /api/push/notify en Amplify)
                                      │ Expo Push API
                                      ▼
                            Dispositivo Android del domiciliario
```

- **Token del dispositivo**: la app móvil pide permiso, obtiene el Expo Push Token con el `projectId` de EAS y lo registra con la RPC `register_push_token`; al cerrar sesión lo elimina con `unregister_push_token`. Tabla: `public.push_tokens` (migración `202612140001_push_tokens.sql`). En Expo Go el registro puede no estar disponible; para push completo usa la APK instalada en un teléfono real con Google Play Services.
- **Disparador**: la migración `202612150001_push_assignment_webhook.sql` instala `pg_net`, la tabla privada `app_private.push_webhook_config`, el trigger `push_assignment_webhook` (solo `INSERT` en asignaciones) y la función `app_private.notify_assignment_push()`. El trigger es **best-effort**: si el webhook falla o no está configurado, la asignación nunca se bloquea.
- **Receptor de producción (decisión actual)**: Edge Function `supabase/functions/push-notify/index.ts`, desplegada con `verify_jwt = false` (se protege con `x-push-secret`). Valida membresía/perfil activos, pedido vigente y tokens; envía a Expo Push en lotes de 100 y devuelve tickets. Se mantiene desacoplada del hosting web para que un redeploy o caída de Amplify no afecte a los push.
- **Receptor alterno listo**: Route Handler `apps/web/src/app/api/push/notify/route.ts` (misma lógica), desplegado en Amplify con el mismo secreto. En producción responde 401 sin secreto y 200 con secreto; también se validó el acceso a datos con `service_role`. Para adoptarlo como receptor único, ver “Webhook apuntando a Amplify”.

## Configuración

### 1. Secreto compartido

`PUSH_WEBHOOK_SECRET` debe ser **el mismo** en:

1. `apps/web/.env.local` (local) y en Amplify, en los entornos `production` y `preview` (guardado como **secreto** de Amplify).
2. Secretos de Supabase Edge Functions: `npx supabase secrets set PUSH_WEBHOOK_SECRET=<secreto> --project-ref <ref>`.
3. La fila de configuración del webhook (siguiente paso).

En Amplify, `PUSH_WEBHOOK_SECRET` y `SUPABASE_SERVICE_ROLE_KEY` se guardan como secretos (`aws amplifygen3 var set ... --secret`); `var list` los muestra como `******`. Los cambios de variables toman efecto en el siguiente despliegue. Genera un valor aleatorio, por ejemplo `openssl rand -hex 32` o `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. No lo guardes en Git; `.env.example` solo contiene un marcador.

### 2. Webhook en base de datos

Aplica la migración y después escribe la URL y el secreto con SQL de administración (no se versionan):

```sql
update app_private.push_webhook_config
   set url = 'https://<project-ref>.supabase.co/functions/v1/push-notify',
       secret = '<PUSH_WEBHOOK_SECRET>',
       enabled = true,
       updated_at = now()
 where id = 1;
```

La tabla está en el esquema `app_private`, sin permisos para `anon`/`authenticated`; solo la función `security definer` la lee. Para desactivar temporalmente el webhook: `update app_private.push_webhook_config set enabled = false where id = 1;`.

### 3. Edge Function

```bash
npx supabase functions deploy push-notify --project-ref <ref> --use-api --no-verify-jwt
npx supabase secrets set PUSH_WEBHOOK_SECRET=<secreto> --project-ref <ref>
```

`[functions.push-notify] verify_jwt = false` está versionado en `supabase/config.toml`. La función usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (secretos por defecto de Edge Functions). Ver logs en el Dashboard de Supabase → Edge Functions → `push-notify`.

### 4. Webhook apuntando a Amplify (alternativa)

La app `logistica-ac` está desplegada en Amplify (producción https://logistica-ac.amplify.app) y el Route Handler ya está configurado con el mismo `PUSH_WEBHOOK_SECRET`. Para que el webhook pase de la Edge Function a Amplify:

```sql
update app_private.push_webhook_config
   set url = 'https://logistica-ac.amplify.app/api/push/notify', updated_at = now()
 where id = 1;
```

Tras el cambio, crea un pedido de prueba y asígnalo para verificar el push. Si Amplify pasa a ser el receptor único, la Edge Function puede eliminarse (`npx supabase functions delete push-notify --project-ref <ref>`); hoy se conserva como receptor principal. El payload que envía el trigger tiene la forma estándar de Supabase Database Webhooks: `{type:"INSERT", table:"business_order_assignments", schema:"public", record:{...}, old_record:null}`.

## Verificación y pruebas

1. La app debe estar instalada en un **teléfono Android real** con Google Play Services, sesión iniciada como domiciliario y permiso de notificaciones concedido. Comprueba que aparece una fila en `public.push_tokens` para el usuario.
2. Crea un pedido desde `/panel/pedidos` y asígnalo al domiciliario (o reasígnalo). El `INSERT` en `business_order_assignments` dispara el webhook.
3. En Supabase comprueba la respuesta de `pg_net`:

   ```sql
   select id, status_code, content, created
     from net._http_response
    order by id desc
    limit 5;
   ```

   Debe aparecer `status_code = 200` y un contenido como `{"ok":true,"sent":1,"ticketErrors":0,"tickets":[{"status":"ok",...}]}`.
4. Comprueba el recibo de Expo con el `id` del ticket (los recibos pueden tardar unos segundos):

   ```bash
   curl -s -X POST https://exp.host/--/api/v2/push/getReceipts \
     -H 'Content-Type: application/json' \
     -d '{"ids":["<ticket-id>"]}'
   ```

   Debe devolver `"status":"ok"`; si devuelve `DeviceNotRegistered`, el token quedó obsoleto (reinstala/abre la app y vuelve a iniciar sesión para registrar uno nuevo).
5. La notificación esperada es **“Nuevo pedido asignado”** con el cliente, dirección, barrio y ciudad del pedido.

En la corrida de verificación del 2026-12-15 (pedido temporal “PUSH E2E”, luego eliminado) el webhook respondió `200` con `sent: 1`, `ticketErrors: 0` y ticket `ok`; los recibos de Expo de la prueba directa y de la asignación devolvieron `status: "ok"`, y ambas notificaciones se vieron en el teléfono real.

Pruebas de autorización útiles (sin enviar push):

```bash
# Sin secreto → 401
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://<project-ref>.supabase.co/functions/v1/push-notify \
  -H 'Content-Type: application/json' -d '{"type":"INSERT","table":"other"}'

# Con secreto y tabla distinta → {"ok":true,"skipped":"other_table"}
curl -s -X POST https://<project-ref>.supabase.co/functions/v1/push-notify \
  -H 'Content-Type: application/json' -H 'x-push-secret: <secreto>' \
  -d '{"type":"INSERT","table":"other"}'
```

En local, el Route Handler equivalente responde igual en `http://127.0.0.1:3000/api/push/notify`.

## Límites y operación

- Solo se notifica el **INSERT de una asignación** (pedido nuevo o reasignación). Los cambios de estado hechos desde la APK no generan push al cliente; no existe notificación al cliente.
- El trigger no reintenta ni registra fallos de negocio; la respuesta HTTP queda en `net._http_response` para diagnóstico. Si el teléfono está apagado o sin red, FCM/Expo pueden descartar el mensaje; no hay reintentos propios.
- Los tokens obsoletos no se borran automáticamente. Si Expo devuelve `DeviceNotRegistered`, hay que limpiar `push_tokens` o volver a iniciar sesión en el dispositivo.
- No hay APNs/iOS configurado; la app es Android. Si se activa “Push security” (Enhanced Security) en el proyecto de Expo, hay que definir `EXPO_ACCESS_TOKEN` y enviarlo en la cabecera `Authorization` de las llamadas a `exp.host` (hoy no se envía).
- El secreto del webhook viaja como cabecera `x-push-secret`; la Edge Function está publicada sin verificación JWT pero rechaza peticiones sin secreto (401). Rota el secreto en los tres lugares si se filtra.
- `pg_net` encola la petición de forma asíncrona; la asignación puede confirmarse antes de que termine el envío del push.
