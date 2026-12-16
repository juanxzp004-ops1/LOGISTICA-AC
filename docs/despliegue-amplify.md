# Despliegue web en AWS Amplify (Gen 3)

Estado: **publicado y verificado** (2026-12-15).

| Recurso | Valor |
| --- | --- |
| App Amplify | `logistica-ac` (AWS Amplify Gen 3) |
| Región AWS | `us-east-2` (región home de la cuenta; los servicios regionales fuera de ella se deniegan) |
| Producción | https://logistica-ac.amplify.app |
| Preview | https://preview-4rqh--logistica-ac.amplify.app |
| Repositorio | `juanxzp004-ops1/LOGISTICA-AC`, rama `main` conectada |
| Directorio de la app | `apps/web` |

## Cómo se construye

`apps/web/amplify.jsonc` define el build de la app:

```jsonc
{
  "name": "logistica-ac",
  "deploy": {
    "install": "cd ../.. && npm ci",
    "build": "npx @aws-amplifygen3/adapter-nextjs",
    "output_directory": ".amplify"
  }
}
```

- El adaptador `@aws-amplifygen3/adapter-nextjs` (dependencia de desarrollo de `apps/web`) ejecuta `next build` y genera `.amplify/` con el manifiesto de rutas y el servidor para Amplify. `.amplify/` es salida generada e ignorada por Git.
- El build corre en la nube (Node.js 24 en Amplify); no sube `node_modules` ni `.amplify`.
- `amplify.yml` es la configuración heredada de Amplify Hosting clásico; el flujo actual es Gen3 con `amplify.jsonc` y `aws amplifygen3`.
- Producción y preview usan la misma app y el mismo repositorio.

## Auto-despliegue

La app está conectada a GitHub (`main`): un push a `main` crea un despliegue de **producción** automáticamente. Los pushes de los commits recientes (`f43a1c8`, `08994f0`, `c168df7`) generaron despliegues correctos; el último visible en `deployment list` es la referencia.

```bash
# Requiere AWS CLI v2 actualizado (subcomando aws amplifygen3) y aws login
aws amplifygen3 deployment list --app logistica-ac --env production --region us-east-2
```

Las ramas distintas de `main` y los pull requests pueden desplegar a `preview`. La URL de preview visible es la del entorno `preview`.

## Variables de entorno

Se gestionan con `aws amplifygen3 var ...` (no en `amplify.jsonc` ni en el repo). Producción y preview tienen el mismo juego:

| Variable | Tipo | Uso |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Pública | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Pública | Clave publicable de Supabase |
| `NEXT_PUBLIC_SITE_URL` | Pública | `https://logistica-ac.amplify.app` (enlaces de invitación/recuperación y comprobaciones de origen) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secreta** | Solo servidor (Route Handlers); nunca en el cliente |
| `PUSH_WEBHOOK_SECRET` | **Secreta** | Secreto compartido del webhook de push (mismo valor que en Supabase y `.env.local`) |
| `AMPLIFY_MONOREPO_APP_ROOT` | Gestionada | `apps/web` |

Las dos variables secretas quedaron guardadas como **secretos de Amplify**: `var list` las muestra como `******`, no en texto plano. `NEXT_PUBLIC_*` son valores públicos por diseño.

```bash
# Ver variables (los secretos aparecen como ******)
aws amplifygen3 var list --app logistica-ac --env production --region us-east-2

# Cambiar una variable pública
aws amplifygen3 var set NEXT_PUBLIC_SITE_URL https://logistica-ac.amplify.app \
  --app logistica-ac --env production --region us-east-2

# Cambiar un secreto: leer el valor por stdin, nunca pasarlo como argumento
# (PowerShell: <valor> | aws amplifygen3 var set NOMBRE --secret ...)
```

Los cambios de variables **toman efecto en el siguiente despliegue**: tras cambiar un secreto hay que redeployar (push a `main` o deploy manual).

## Despliegue manual y operación

Requisitos: AWS CLI v2 actualizado (`aws amplifygen3`), sesión con `aws login` y perfil en `us-east-2`. Ejecutar desde `apps/web` (donde está `amplify.jsonc`) o pasar `--app logistica-ac`.

```bash
cd apps/web
aws amplifygen3 deploy --env production --region us-east-2   # producción
aws amplifygen3 deploy --region us-east-2                    # preview (por defecto)
```

- `deploy` sube el código, construye en la nube y espera el resultado; imprime la URL y verifica que responda.
- Si no hay app con ese nombre, el comando la crea (no aplica aquí: `logistica-ac` ya existe).
- Para ver logs de un despliegue: `aws amplifygen3 logs --help` y `aws amplifygen3 deployment --help`.
- Rollback: `aws amplifygen3 rollback --help`; se puede volver a un despliegue anterior.
- La app puede generar cargos en AWS; no la elimines sin autorización (`aws amplifygen3 app delete` borra app y entornos).

## Verificación

1. `https://logistica-ac.amplify.app` y `/panel` responden; login del propietario funciona y el Dashboard muestra datos reales de Supabase (12 pedidos, 100.0%, 188 min, 11 pines, 1 domiciliario) sin errores JavaScript.
2. `GET /api/dashboard` devuelve datos reales con la sesión iniciada.
3. `POST https://logistica-ac.amplify.app/api/push/notify`:
   - sin `x-push-secret` → **401**;
   - con el secreto correcto y una tabla distinta → `{"ok":true,"skipped":"other_table"}`;
   - con una membresía/empresa reales y un pedido inexistente → `{"ok":true,"skipped":"order_not_found"}` (valida el acceso con `service_role`).
4. El webhook activo de push sigue apuntando a la Edge Function de Supabase (ver [`push-notificaciones.md`](push-notificaciones.md)); el Route Handler de Amplify queda listo como alternativa con el mismo secreto.
5. Preview: `https://preview-4rqh--logistica-ac.amplify.app`. Su `NEXT_PUBLIC_SITE_URL` apunta a producción; si se usa preview para probar invitaciones/recuperación, conviene ajustarla a la URL de preview.
6. En Supabase Auth, para que los enlaces de invitación/recuperación enviados por correo vuelvan al dominio público, el **Site URL** y la lista de **Redirect URLs** deben incluir `https://logistica-ac.amplify.app` (producción) y, si aplica, la URL de preview. El login por contraseña no depende de esta lista.

## Decisión sobre el webhook de push

El webhook de `business_order_assignments` **se queda en la Edge Function `push-notify`** de Supabase:

- Ya está probado de extremo a extremo con un teléfono real (asignación → webhook → Edge Function → Expo Push → notificación visible).
- Mantiene el push independiente del hosting web: un redeploy o una caída de Amplify no bloquea las notificaciones.
- El Route Handler `/api/push/notify` de la web (Amplify) está configurado con el mismo `PUSH_WEBHOOK_SECRET`, valida el secreto y reenvía a la Edge Function; está verificado en producción como alternativa. Para cambiar el receptor basta actualizar la URL en `app_private.push_webhook_config` (ver [`push-notificaciones.md`](push-notificaciones.md)). La Edge Function debe seguir desplegada porque el Route Handler delega en ella.

## Notas

- El acceso a AWS se hizo con `aws login` (credenciales temporales de consola) y AWS CLI v2. No hay claves de AWS ni secretos en el repositorio.
- No hay dominio personalizado configurado; se usa el dominio `*.amplify.app`.
- Los secretos de Amplify no se pueden leer de vuelta; si se pierde el valor de `PUSH_WEBHOOK_SECRET`, hay que rotarlo en Amplify, Supabase Edge Functions, la configuración del webhook y `.env.local`.
