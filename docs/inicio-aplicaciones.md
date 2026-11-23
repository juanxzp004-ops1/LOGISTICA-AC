# Inicio de aplicaciones web y móvil

Este documento describe los flujos de autenticación y el primer módulo funcional de pedidos.

## Paquetes

- `apps/web`: Next.js y React; acceso empresarial de propietarios y administradores.
- `apps/mobile`: Expo y React Native; acceso de domiciliarios y personas naturales.
- `packages/shared`: tipos de PostgreSQL, validaciones Zod y decisión de experiencia por tipo de cuenta/rol.
- Supabase es el único backend y proveedor de Auth para ambas apps. RLS sigue controlando los datos.

## Pedidos implementados

La web protegida `/panel/pedidos` lista y muestra el detalle e historial de pedidos de la empresa activa. Permite crear y editar pedidos abiertos, asignar o reasignar domiciliarios activos de la misma empresa y cancelar pedidos no cerrados. El formulario de asignación solo presenta membresías courier activas y perfiles activos; la RPC vuelve a validar la autorización en PostgreSQL.

Android distingue dos experiencias. El domiciliario consulta los pedidos asignados que permite RLS, ve su historial y actualiza únicamente las transiciones disponibles. Al registrar una no entrega elige un motivo; `other` exige observación. La persona natural consulta sus pedidos privados, crea pedidos y edita/cancela únicamente mientras estén pendientes. También ve modalidad y estado de pago. Ambas interfaces guardan cambios por las RPC existentes, que registran historial dentro de la transacción.

No se añadió migración de esquema: las tablas, RLS, validaciones, RPC y auditoría ya estaban presentes en `202611020001_core_schema_auth_rls.sql`; se ampliaron las pruebas pgTAP. La aplicación no agrega seguimiento público, GPS, fotografías ni firma.

## Autenticación

El cliente web usa `@supabase/ssr` y cookies compatibles con Next.js. `apps/web/src/proxy.ts` valida las solicitudes de `/panel/*`; la página servidor verifica perfil activo, cuenta empresarial, rol de propietario/administrador, membresía y empresa activa. Cerrar sesión elimina la sesión y vuelve al inicio.

Android usa `@supabase/supabase-js` con AsyncStorage, renovación automática y revalidación del usuario al abrir y reanudar la app. La aplicación acepta domiciliarios activos con empresa activa y personas naturales activas. La interfaz de registro solo crea personas naturales. El trigger del esquema establece ese tipo por defecto; no se acepta que el usuario lo elija desde metadatos.

El Custom Access Token Hook se habilita localmente en `supabase/config.toml` y se implementa en `supabase/migrations/202611020003_auth_token_claims.sql`. Verifica perfil, membresía y empresa activos y agrega `profile_id`, `account_type`, `role` y `company_id` a `app_metadata.logistica`. Los claims orientan la app; las comprobaciones vigentes de RLS son las que autorizan el acceso. Ver [`autenticacion-y-sesiones.md`](autenticacion-y-sesiones.md) para detalles y límites de las sesiones existentes.

## Variables de Supabase

La web usa NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY; Expo usa EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY. Los archivos locales ignorados por Git estan configurados para Supabase Cloud. La URL debe ser la raiz HTTPS del proyecto, sin /rest/v1/. Los ejemplos contienen marcadores, no credenciales.

La clave publica puede estar en clientes y RLS limita el acceso. SUPABASE_SERVICE_ROLE_KEY se usa solo en Route Handlers del servidor; no se incluye en Expo ni en el navegador. Las rutas de invitacion y gestion requieren la clave Cloud como secreto privado del servidor antes de funcionar.

El telefono accede a la base de datos Cloud por HTTPS y no requiere adb reverse. Metro sigue necesitando conexion de desarrollo LAN/tunel o un build. Supabase local se conserva para las pruebas SQL y no se ha reiniciado. Consulta docs/migracion-supabase-cloud.md para el procedimiento remoto pendiente de aprobacion.

## Comandos en Windows

Desde la raíz:

```powershell
npm.cmd run dev:web
npm.cmd run dev:mobile -- --lan
npm.cmd run typecheck
npm.cmd run build --workspace @logistica-ac/web
npm.cmd run test:auth:local
npx.cmd supabase test db --local
```

Para exportar el bundle Android:

```powershell
Set-Location apps/mobile
$env:EXPO_NO_TELEMETRY = '1'
npx.cmd expo export --platform android --output-dir dist
Set-Location ../..
```

`EXPO_NO_TELEMETRY` evita que Expo intente escribir preferencias fuera del proyecto en esta terminal; no cambia Windows.

## Resultados de esta etapa

- `npm.cmd run test:auth:local`: 24 comprobaciones reales con GoTrue local; sesiones para los cuatro perfiles permitidos, claims correctos, rechazo de cuenta sin empresa y empresa suspendida, bloqueo de nuevos inicios y renovaciones al desactivar, y RLS con JWT previo. Se limpiaron las cuentas y empresa temporales.
- `npx.cmd supabase test db --local`: 93/93 pruebas (18 estructurales y 75 de seguridad/comportamiento), ejecutadas en PostgreSQL local.
- Typecheck de web, móvil y shared completado.
- Build de producción web completado; `/panel` queda como página dinámica protegida por Proxy.
- Exportación Android completada. El bundle compila, pero no se instaló en un dispositivo porque `adb` no está disponible.
- Una solicitud HTTP sin sesión a `/panel` recibió 307 hacia `/`.

No se conectó un proyecto remoto. Tampoco se recorrieron visualmente los formularios en navegador ni en Android real/emulado; las compilaciones prueban la construcción del bundle, no la experiencia en dispositivo.

## Pendientes antes de usuarios reales

- Crear un backend seguro para alta de empresa/propietario e invitación de domiciliarios. No colocar `service_role` en web o Android.
- Definir y configurar confirmación de correo y requisitos de contraseñas para el entorno de producción; la configuración local facilita las pruebas.
- Probar los formularios en navegador y emulador/teléfono Android cuando estén disponibles.
- Añadir pruebas de interfaz automatizadas cuando se defina/disponibilice un entorno de navegador y dispositivo Android.

## Gestión de empresas, administradores y domiciliarios

La decisión funcional más reciente establece que los administradores de una empresa tienen permisos iguales. Esta regla se aplica a las RPC y a la interfaz de gestión. `AGENTS.md` conserva una regla anterior que reserva al propietario la gestión de administradores; la decisión posterior de este bloque prevalece sin modificar ese archivo.

### Implementado

- Migraciones `202611020004_company_management.sql` y `202611020005_company_management_security.sql` agregan invitaciones, eventos de auditoría, aceptación segura, revocación, activación y desactivación.
- Un propietario o administrador activo de una empresa puede invitar administradores y domiciliarios de esa misma empresa. Se conserva la unicidad de membresía por usuario.
- La invitación caduca en una hora. Se bloquea un segundo pendiente para el mismo correo. El usuario acepta autenticado con ese mismo correo verificado; se rechazan correo distinto, cuenta con pedidos personales, empresa inactiva y membresía ya existente.
- Para cuentas nuevas, la invitación de Auth crea un perfil inactivo hasta la aceptación. El enlace permite crear contraseña y aceptar; el Custom Access Token Hook admite solo los métodos de correo asociados a una invitación vigente. RLS y las RPC personales no permiten usar la cuenta durante ese estado.
- Para cuentas existentes, Auth envía un enlace de acceso sin crear otra cuenta. El usuario entra con su identidad existente y acepta la invitación de su correo.
- Desactivar un domiciliario cierra asignaciones abiertas, deja los pedidos sin asignar y registra eventos. Reactivarlo conserva el historial y lo deja inicialmente no disponible.
- Administradores pueden desactivar a otros administradores, pero no a sí mismos. La reactivación de membresías la puede realizar cualquier administrador activo de la misma empresa.
- La pantalla `/panel/gestion` muestra empresa, propietario, miembros, invitaciones, actividad y pedidos abiertos asignados. Ninguna operación está disponible desde Android.

### Bloqueos y límites

- **Alta de empresas:** no se habilitó. El esquema no tiene identidad ni rol de operador autorizado; `create_company_with_owner` solo admite contexto `service_role`. El propietario debe definir quién será el operador y cómo se autentica/audita antes de exponer esa operación.
- **Correo local:** `npm.cmd run test:auth:invitation:local` comprobó contra GoTrue y Mailpit que una invitación nueva genera un correo local y que Auth acepta el enlace. La prueba limpia la identidad temporal y el mensaje. Esto valida la capa de envío/verificación de Auth, pero no un recorrido visual completo desde el formulario administrativo del navegador.
- La clave local `SUPABASE_SERVICE_ROLE_KEY` se usa solo en el Route Handler `apps/web/src/app/api/company-management/route.ts` y solo está en `apps/web/.env.local`, ignorado por Git. Nunca se usa en componentes cliente ni Android. Para otra máquina, obtén la clave de Supabase local y añádela a ese archivo sin compartirla.
- La vigencia es de una hora, alineada con la configuración local de OTP. Una invitación vencida se muestra como vencida y puede reemplazarse al volver a invitar. El reenvío no reutiliza un enlace viejo.
- Desactivar una membresía también desactiva el perfil completo porque el esquema permite una sola empresa por cuenta. Reactivarla restaura el acceso a esa membresía.

### Ejecución local

```powershell
$env:SUPABASE_HOME = Join-Path $PWD '.supabase-local'
$env:SUPABASE_TELEMETRY_DISABLED = '1'
$env:PATH = 'C:\Users\palac\AppData\Local\Programs\DockerDesktop\resources\bin;' + $env:PATH
npx.cmd supabase migration up --local
npx.cmd supabase test db --local
npm.cmd run typecheck
npm.cmd run build --workspace @logistica-ac/web
```

Las pruebas de invitaciones están en `supabase/tests/account_management.test.sql`; las pruebas previas de estructura y pedidos permanecen en `database.test.sql` y `security.test.sql`.

Resultado local: las 3 suites pgTAP aprobaron 138/138 aserciones; `npm.cmd run typecheck` y el build web terminaron correctamente. La prueba real de enlace de Auth y el establecimiento de contraseña inicial también pasan en GoTrue/Mailpit; el test previo de Auth volvió a aprobar 24/24. El flujo de aceptación de membresía tras retorno del enlace fue validado en SQL, pero queda pendiente de prueba visual en navegador porque no hay un host de navegador disponible en esta sesión.
