# LOGÍSTICA A&C

**CONEXIÓN EXACTA, ENTREGA PERFECTA.**

LOGÍSTICA A&C es una plataforma de gestión logística con una web empresarial y una aplicación Android conectadas a un backend compartido.

## Estado actual

Este monorepo incluye el esquema y la seguridad de Supabase, autenticación compartida, el módulo de pedidos empresarial y personal, la gestión de equipo y el Dashboard de Despacho. Las claves se guardan en archivos locales ignorados por Git; la app web usa el proyecto remoto configurado en `apps/web/.env.local`. La web empresarial está publicada en **https://logistica-ac.amplify.app** (AWS Amplify Gen 3, con auto-despliegue desde `main`).

## Estructura

- `apps/web/`: plataforma empresarial con Next.js.
- `apps/mobile/`: aplicación Android con Expo y React Native.
- `packages/shared/`: tipos, validaciones y reglas compartidas.
- `supabase/migrations/`: esquema, políticas RLS y Auth Hook versionados.
- `supabase/functions/`: Edge Functions (receptor del webhook de push).
- `supabase/tests/`: pruebas pgTAP de estructura y seguridad.
- `docs/`: decisiones, arquitectura y procedimientos locales.
- `AGENTS.md`: reglas, roles y alcance del producto.

## Autenticación y seguridad

Web y Android usan el mismo Supabase Auth. La web conserva la sesión en cookies, valida `/panel` con Next.js Proxy y comprueba perfil, membresía y empresa activa en el servidor. Android conserva la sesión con AsyncStorage, la revalida al reanudarse y permite el registro público solo de personas naturales.

El Custom Access Token Hook local rechaza perfiles ausentes/inactivos y cuentas empresariales sin membresía/empresa activa. Añade claims de perfil, rol y empresa a `app_metadata.logistica`; RLS continúa siendo la autoridad del acceso a datos.

El módulo de pedidos reutiliza RPC con autorización y auditoría en PostgreSQL. La web permite gestionar pedidos empresariales y la app Android diferencia domiciliarios y personas naturales. En PostgreSQL local se ejecutaron 93/93 aserciones pgTAP. Typecheck, build web y exportación Android finalizaron correctamente. El flujo real se validó con la APK en un emulador Android 16 (login del domiciliario, pedido asignado, recogido → en camino → entregado y su reflejo en el Dashboard web) y las notificaciones push se probaron contra un dispositivo real con recibo `ok` de Expo. Consulta [`docs/inicio-aplicaciones.md`](docs/inicio-aplicaciones.md), [`docs/base-de-datos-y-seguridad.md`](docs/base-de-datos-y-seguridad.md) y [`docs/push-notificaciones.md`](docs/push-notificaciones.md) para reglas, límites y operación.

## Dashboard de Despacho (`/panel`)

La ruta `/panel` integra el **Dashboard de Despacho y Rutas** con datos reales de Supabase mediante `GET /api/dashboard` (pedidos, asignaciones, domiciliarios, empresa y eventos de la empresa activa):

- Filtros de periodo: Hoy, Esta Semana, Mes, Año y rango personalizado, con KPIs reales (total, eficiencia sobre pedidos finalizados y tiempo promedio de entrega) y curva por franja horaria.
- Mapa Leaflet con los pedidos geolocalizados, rutas estimadas entre las paradas de cada domiciliario y búsqueda por cliente, pedido, barrio o domiciliario.
- Panel lateral con **Domiciliarios Activos** y **Envíos en Curso**, búsqueda, filtros por ciudad/estado y modales de ruta/contacto.
- Actualización automática de pedidos cada 30 segundos y del mapa cada 4 minutos, con etiquetas de última sincronización, cuenta regresiva y botones de sincronización manual independientes.
- Notificaciones derivadas de la operación real (sin asignar, novedades, pendientes antiguos, último movimiento) y cierre de sesión real.

El mapa usa la ubicación real de los pedidos; el GPS en vivo de los domiciliarios aún no está habilitado. La sincronización del Dashboard es de solo lectura: no modifica estados ni asignaciones. Las dependencias nuevas de la web son `leaflet` y `@types/leaflet`.

## Despliegue web (Amplify)

La web está publicada con AWS Amplify Gen 3 en **https://logistica-ac.amplify.app** (producción) y **https://preview-4rqh--logistica-ac.amplify.app** (preview). La app `logistica-ac` (región `us-east-2`) está conectada a GitHub `main`: cada push a `main` despliega producción automáticamente. El build usa `apps/web/amplify.jsonc` y `@aws-amplifygen3/adapter-nextjs`; las variables `SUPABASE_SERVICE_ROLE_KEY` y `PUSH_WEBHOOK_SECRET` están guardadas como secretos de Amplify, y las `NEXT_PUBLIC_*` como variables públicas. El procedimiento, la verificación, el rollback y las notas de costos están en [`docs/despliegue-amplify.md`](docs/despliegue-amplify.md).

## Notificaciones push

Los domiciliarios reciben notificaciones push cuando se les asigna un pedido y cuando un pedido suyo se **cancela**, **edita** o **reasigna**. La app registra su Expo Push Token en `public.push_tokens`; triggers de Supabase (`push_assignment_webhook` y `push_order_event_webhook`, con `pg_net`) llaman por HTTPS a la Edge Function `push-notify`, que valida el secreto `PUSH_WEBHOOK_SECRET`, envía el push por Expo Push y registra los tickets. La Edge Function `push-receipts` revisa los recibos cada 10 minutos (pg_cron) y borra automáticamente los tokens obsoletos (`DeviceNotRegistered` / `InvalidCredentials`), igual que los errores de ticket inmediatos. El Route Handler `/api/push/notify` de Amplify valida el secreto y reenvía a la Edge Function.

El webhook activo apunta a la Edge Function `push-notify` de Supabase (ya validada y desacoplada del hosting); el Route Handler `/api/push/notify` de Amplify valida el secreto y reenvía a la Edge Function. La entrega real se verificó inicialmente con recibo `ok` y confirmación en un teléfono Android real; después se probaron los avisos de cancelación/edición/reasignación y la limpieza de tokens (ticket y recibo). El aviso push al **cliente final** no está implementado: los pedidos empresariales solo guardan nombre/teléfono y no hay cuenta ni token del cliente; los personales los gestiona el propio cliente. Para eso habría que elegir SMS/WhatsApp/email o cuentas de cliente. El montaje, la configuración de secretos, las pruebas y los límites están en [`docs/push-notificaciones.md`](docs/push-notificaciones.md).

## APK Android

La APK preview para teléfonos reales está en `apps/mobile/dist/LogisticaAC-0.1.0-preview-universal.apk` (**44 MB**, `arm64-v8a` + `x86_64`, firma debug, ignorada por Git). La primera build solo incluía `x86_64` (para el emulador) y por eso los teléfonos ARM la rechazaban como “archivo no compatible”; la universal corrige eso. Instalación, verificación de ABIs, hash y notas de compilación en [`docs/apk-android.md`](docs/apk-android.md).

## Desarrollo

Consulta [`docs/inicio-aplicaciones.md`](docs/inicio-aplicaciones.md) para dependencias, pantallas y comandos. El alta de empresas e invitación de domiciliarios necesita un backend seguro todavía pendiente.

Las variables locales se guardan en `apps/web/.env.local` y `apps/mobile/.env`, excluidas por `.gitignore`. Nunca coloques la clave `service_role` o una clave secreta en las aplicaciones.
