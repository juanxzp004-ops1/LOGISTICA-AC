# Autenticación y sesiones

Fecha de actualizaci—n: 4 de noviembre de 2026. El c—digo usa Supabase Cloud cuando se configuran las variables locales; la migración remota, el hook y los redirects de Auth siguen pendientes de aplicar/configurar.

## Identidad y separación de las aplicaciones

- Supabase Auth es el único proveedor de identidad para web y Android.
- El trigger de base de datos crea `profiles` como `natural_person` de forma predeterminada. El registro público solo existe en Android y no ofrece selección de rol empresarial.
- Propietarios y administradores activos con membresía y empresa activa usan la web.
- Domiciliarios empresariales activos y personas naturales activas usan Android.
- El alta empresarial y las invitaciones de domiciliarios siguen pendientes de un backend seguro; no se expone `service_role` en las apps.

## Custom Access Token Hook

`supabase/config.toml` habilita el hook local `pg-functions://postgres/public/reject_inactive_auth_user`. La migración `202611020003_auth_token_claims.sql` actualiza la función. GoTrue lee esta configuración al iniciar el stack.

El hook devuelve HTTP 403 si el perfil falta o está inactivo, si una cuenta empresarial no tiene una membresía activa asociada a una empresa activa, si una persona natural tiene una membresía empresarial o si el tipo de cuenta no está permitido. Se ejecuta al emitir o renovar un JWT.

Para cuentas admitidas añade a `app_metadata.logistica` los campos `profile_id`, `account_type`, `role` y `company_id`. El claim superior estándar `role` de Supabase permanece en `authenticated`. Los claims personalizados describen el perfil y ayudan a seleccionar la experiencia de la app; **no conceden acceso por sí solos**. RLS sigue verificando el estado vigente en PostgreSQL.

La función usa `SECURITY DEFINER` para leer el estado necesario pese al RLS; tiene `search_path` vacío, referencias de tablas calificadas, y `EXECUTE` está revocado a `PUBLIC`, `anon` y `authenticated`, concedido exclusivamente a `supabase_auth_admin`. No se añadieron políticas ni permisos RLS para usuarios de la app.

## Sesiones y protección

### Web

El cliente usa `@supabase/ssr` para conservar la sesión en cookies compatibles con Next.js. `src/proxy.ts` valida la sesión de `/panel/*`; la página `/panel` vuelve a consultar perfil, membresía, rol y empresa activa en el servidor. Solo acepta `business` con rol `owner` o `admin`. El botón de cierre de sesión termina la sesión y vuelve al inicio.

### Android

El cliente usa AsyncStorage, renovación automática y comprobación al abrir o reanudar la app. Después vuelve a consultar el perfil y, para un domiciliario, su membresía y empresa activa. Rechaza propietarios/administradores, domiciliarios sin empresa y otros perfiles incompatibles. El registro público crea una persona natural; las cuentas de domiciliario las crea la empresa mediante el flujo seguro pendiente.

### Desactivación y sesiones existentes

El hook impide nuevos inicios y renovaciones cuando observa un perfil inactivo. Un JWT de acceso ya emitido no se vuelve criptográficamente inválido de inmediato: sigue siendo verificable hasta su expiración. Sin embargo, RLS consulta el estado activo y bloquea inmediatamente las filas protegidas; la prueba local lo verificó con un JWT anterior. Al renovar, GoTrue ejecuta el hook y rechaza la sesión. La app vuelve a comprobar la cuenta al reanudarse.

## Variables locales

`apps/web/.env.local` y `apps/mobile/.env` contienen únicamente URL local y clave publicable local; ambos están ignorados por Git. No se escriben claves `service_role` o secretas en las apps, documentación o pruebas. Los archivos `.env.example` contienen marcadores.

El script `scripts/test-auth-local.mjs` obtiene la configuración mediante la CLI local, exige URL loopback y crea los `.env` si no existen. Si encuentra uno que no coincide, lo conserva y detiene la escritura. Para Android Emulator usa `10.0.2.2`; un teléfono físico requiere la IP local del PC.

## Verificación realizada

- `npm.cmd run test:auth:local`: 24 comprobaciones reales contra GoTrue, PostgreSQL, PostgREST y RLS local. Verificó inicios para persona natural, propietario, administrador y domiciliario; claims; cuenta sin empresa; empresa suspendida; inicio y renovación tras desactivación; y RLS de una sesión anterior. También verificó la matriz de acceso compartida, que el registro ignora roles empresariales enviados por el usuario, e inicio/cierre con el cliente Supabase JS. El cierre borra la sesión local. Se eliminaron las seis cuentas y los datos temporales.
- `npx.cmd supabase test db --local`: en la ejecución más reciente 93/93 aserciones pgTAP (18 estructurales y 75 de comportamiento/seguridad, ahora incluyendo el módulo de pedidos).
- `npm.cmd run typecheck`: web, móvil y shared sin errores.
- `npm.cmd run build --workspace @logistica-ac/web`: build completado; `/panel` se genera dinámicamente con Proxy.
- `npx.cmd expo export --platform android --output-dir dist` desde `apps/mobile`: bundle Android exportado; no equivale a instalarlo en un teléfono.
- Una solicitud HTTP local sin cookie a `/panel` respondió 307 hacia `/`.

No se ejecutó prueba visual del formulario web ni se instaló la app en un dispositivo/emulador. `adb` no está disponible en PATH. La autenticación y el hook sí se comprobaron contra GoTrue real local.

## Comandos

Desde la raíz, con Supabase local iniciado:

```powershell
npm.cmd run test:auth:local
npx.cmd supabase test db --local
npm.cmd run typecheck
npm.cmd run build --workspace @logistica-ac/web
```

Para exportar Android:

```powershell
Set-Location apps/mobile
$env:EXPO_NO_TELEMETRY = '1'
npx.cmd expo export --platform android --output-dir dist
Set-Location ../..
```

`EXPO_NO_TELEMETRY` solo afecta ese proceso. Estas pruebas no requieren `db reset`.

## Invitaciones empresariales

Los correos locales de invitación se verifican primero en GoTrue (`/auth/v1/verify`) y redirigen a la raíz web. La aplicación admite los retornos con `code`, `token_hash` y tokens en el fragmento (`access_token`/`refresh_token`). Los valores de un solo uso se quitan del URL antes de completar operaciones asíncronas. Si el correo ya se verificó en un clic anterior y Auth informa que el enlace se usó, la página intenta continuar solo con la sesión verificada que quedó en ese mismo navegador. Sin esa sesión, muestra que hace falta reenviar la invitación; no activa una membresía.

La membresía se activa únicamente después de verificar al usuario autenticado. `accept_my_company_invitation()` comprueba el correo confirmado contra la invitación pendiente, activa el perfil y registra una sola membresía; un enlace repetido o una segunda llamada a la RPC no vuelve a aceptarla.

La prueba integral local genera dos correos únicos de `example.test`: una cuenta nueva invitada como domiciliario y una cuenta existente invitada como administradora. Envía ambos por la ruta web real, lee los enlaces desde Mailpit, verifica los enlaces con GoTrue, establece la contraseña inicial de la cuenta nueva, acepta las invitaciones, inicia sesión y revisa el listado de gestión. Al terminar desactiva ambas membresías de prueba y conserva el historial inmutable. No elimina cuentas, invitaciones ni eventos aceptados.

Con Supabase local y la web en `127.0.0.1:3000`:

```powershell
node scripts/test-company-invitations-e2e-local.mjs
```

El script requiere `apps/web/.env.local` y `docs/credenciales-locales.txt`; no imprime sus secretos. No usa `db reset` ni servicios remotos.


