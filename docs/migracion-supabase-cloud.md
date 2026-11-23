# LOGISTICA A&C: migracion a Supabase Cloud

Este documento prepara el cambio de las aplicaciones web y Android para usar un proyecto Supabase Cloud. Los archivos de entorno locales estan configurados con la URL y clave publica entregadas por el propietario. No se conecto al proyecto remoto ni se aplicaron migraciones.

## Aplicaciones y variables

- Web: NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en apps/web/.env.local.
- Android: EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY en apps/mobile/.env.
- La URL debe ser la raiz HTTPS del proyecto, sin /rest/v1/. El cliente agrega los endpoints de Auth y PostgREST.
- La clave publishable/anon puede estar en los clientes y depende de RLS para proteger los datos. Nunca incluyas service_role ni una clave secreta en web, Expo, documentacion o Git.
- apps/web/src/lib/supabase-admin.ts solo se usa en el servidor. Las rutas administrativas e invitaciones necesitan una clave privilegiada Cloud como secreto privado del servidor. Esa clave no fue proporcionada ni configurada; dichas operaciones no estan listas en Cloud.
- Los archivos .env.example son plantillas sin credenciales.

## Migraciones existentes

Aplicar y revisar en este orden. No se creo una migracion nueva porque el esquema solicitado ya existe en estos siete archivos:

1. supabase/migrations/202611020001_core_schema_auth_rls.sql - esquema base, perfiles, empresas, membresias, pedidos, relaciones, triggers, RLS y funciones.
2. supabase/migrations/202611020002_profiles_rls_recursion_fix.sql - correccion de recursividad en politicas de perfiles.
3. supabase/migrations/202611020003_auth_token_claims.sql - Auth Hook y claims.
4. supabase/migrations/202611020004_company_management.sql - invitaciones, gestion y auditoria.
5. supabase/migrations/202611020005_company_management_security.sql - seguridad de gestion.
6. supabase/migrations/202611020006_invitation_link_recovery.sql - aceptacion y recuperacion de invitaciones.
7. supabase/migrations/202611020007_pending_only_courier_assignment.sql - asignacion solo mientras el pedido esta pending.

Antes de aplicarlas en Cloud hay que revisar el historial remoto y obtener un dry run. Si el proyecto remoto ya tiene objetos o migraciones, no intentes reconciliarlos con un push automatico.

## Aplicacion remota: requiere aprobacion

No ejecutes estos comandos hasta que el propietario revise la lista y autorice el preflight remoto. No uses db reset. No ejecutes db push sin una segunda revision explicita del dry run.

Desde PowerShell, con Supabase CLI:

    npx.cmd supabase login
    npx.cmd supabase link --project-ref <project-ref>
    npx.cmd supabase migration list
    npx.cmd supabase db push --dry-run

El project-ref se obtiene del Dashboard, no es la URL completa. Revisa que el dry run incluya solo las migraciones esperadas y no altere datos. Despues de aprobarlo expresamente, el comando para aplicar sera:

    npx.cmd supabase db push

Este comando no se ha ejecutado. Si aparecen divergencias, detente y prepara una reconciliacion revisable.

## Auth Cloud

supabase/config.toml solo configura el stack local. Despues de revisar y aplicar las migraciones:

1. En el Dashboard, habilita public.reject_inactive_auth_user como Custom Access Token Hook. Las migraciones ya otorgan a supabase_auth_admin el acceso requerido.
2. Configura Site URL y Additional Redirect URLs con el dominio web real y los destinos de invitacion/recuperacion. El dominio de produccion aun debe definirse. Para desarrollo permite el origen local que realmente uses.
3. Configura confirmacion de correo y SMTP. Mailpit local no recibe los correos de Cloud.
4. Revisa proveedores, vencimiento de enlaces y politica de contrasenas antes de invitar usuarios reales.

El hook bloquea emision y renovacion de tokens para perfiles incompatibles o inactivos. RLS sigue siendo la barrera de acceso a filas; los claims no sustituyen las politicas.

## Alta segura de empresas y usuarios

- No habilites registro publico de empresas ni domiciliarios.
- create_company_with_owner es privilegiada y debe llamarse desde un backend confiable con autorizacion y auditoria. No la expongas a anon ni a clientes.
- Las rutas web de invitacion usan Auth Admin desde el Route Handler. Configura la clave privilegiada como secreto privado del servidor cuando este disponible. Nunca la nombres NEXT_PUBLIC_*.
- El proceso debe verificar la identidad Auth, crear empresa y propietario transaccionalmente mediante el mecanismo existente e invitar administradores/domiciliarios mediante las RPC existentes. El usuario acepta con el enlace y correo verificado; el cliente no define roles en metadatos.
- No insertes usuarios empresariales directamente desde una app cliente.
- Falta definir quien sera el operador autorizado para crear empresas y como se auditan esas altas.

## Prueba en Android y web

Expo accedera a la base Cloud por HTTPS; para la base de datos no hacen falta Docker ni adb reverse. Metro aun necesita una conexion de desarrollo LAN/tunel o un build.

Para probar al domiciliario, primero completa la migracion y configuracion de Auth Cloud, configura el secreto privado del servidor, invita al usuario desde el proceso administrativo, confirma su correo y establece la contrasena. Luego inicia sesion en Android y verifica que solo aparezcan pedidos asignados. La prueba real del telefono sigue pendiente.

Las pruebas SQL supabase test db --local requieren Supabase/PostgreSQL local y no prueban Cloud. Los datos locales no se modificaron ni reiniciaron.
