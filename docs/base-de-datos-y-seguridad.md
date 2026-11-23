# Base de datos y seguridad

Esta guía describe el modelo local en las migraciones `supabase/migrations/202611020001_core_schema_auth_rls.sql`, `202611020002_profiles_rls_recursion_fix.sql` y `202611020003_auth_token_claims.sql`. La web y Android usarán el mismo proyecto Supabase.

## Modelo

- `auth.users` es la identidad administrada por Supabase Auth. Un trigger crea su perfil sin otorgarle roles empresariales.
- `profiles` guarda nombre, teléfono, tipo de cuenta y estado. No guarda contraseñas.
- `companies` es el espacio de una empresa. El único propietario se registra como una membresía `owner`.
- `company_memberships` vincula una persona con una sola empresa (restricción `user_id UNIQUE`) y su rol (`owner`, `admin`, `courier`).
- `courier_details` y `courier_activity` guardan datos y cambios de disponibilidad del domiciliario.
- `business_orders` contiene pedidos empresariales. `business_order_assignments` conserva cada asignación cerrada o vigente; un índice impide dos asignaciones vigentes.
- `business_order_events` registra creación, edición, asignación, reasignación, desasignación, estados y cancelaciones.
- `personal_orders` pertenece a una cuenta natural y nunca lleva asignación. `personal_order_events` guarda creación, edición y cancelación.

Los IDs son UUID y las fechas usan `timestamptz`. El teléfono, ciudad, dirección y descripción del pedido son obligatorios. Los eventos tienen protección contra actualización y borrado. Las cancelaciones conservan el pedido y cambian su estado.

## Roles

| Rol | Acceso previsto |
|---|---|
| Propietario | Gestión administrativa completa de su empresa. |
| Administrador | Mismas operaciones administrativas ordinarias, solo en su empresa. |
| Domiciliario | Pedidos asignados y su historial; estados permitidos mediante RPC. |
| Persona natural | Sus pedidos personales; edición y cancelación mientras estén pendientes. |

Los administradores tienen permisos iguales; no se implementó una matriz granular. Ninguna cuenta puede autoasignarse un rol. La membresía de usuario es única.

## Resultado de la auditoría técnica

La revisión encontró y corrigió estos defectos demostrables antes de ejecutar pruebas:

1. El índice de código de empleado anterior era `(membership_id, employee_code)`, cuya unicidad era redundante con la PK y no impedía repetir el código en otra membresía de la misma empresa. Ahora `courier_details` guarda `company_id`, lo valida con una FK compuesta y el código es único por empresa.
2. La política previa permitía que un domiciliario desactivado leyera eventos de pedidos que tuvo antes. Asignaciones, pedidos e historial ahora usan la comprobación del participante histórico y también requieren perfil y membresía activos; al desactivar, ambos estados se apagan.
3. La RPC de estados permitía a administradores avanzar estados de entrega. Ahora la administración puede cancelar pedidos abiertos, pero solo el domiciliario actualmente asignado puede reportar recogido, en camino, entregado o no entregado.
4. Los pedidos personales editables/cancelables mediante una sesión JWT ya emitida no comprobaban `profiles.is_active` en ambas RPC. Ahora la política y las operaciones personales verifican cuenta activa y tipo natural.
5. Los detalles de edición de pedidos personales guardaban el valor anterior pero no el posterior. Los eventos ahora contienen ambos snapshots.
6. Añadí el Auth Hook para negar emisión/renovación de JWT en cuentas inactivas, y los flujos de desactivación actualizan `profiles.is_active` además de la membresía. Los JWT ya emitidos quedan bloqueados por RLS y RPC hasta su expiración.
7. La asignación y actualización del estado del pedido bloquean las filas de membresía/perfil relevantes durante la operación. Esto evita que una desactivación concurrente deje una asignación nueva a un domiciliario que acaba de quedar inactivo.

Las funciones `guard_profile_identity` y `guard_membership_changes` se definen y eliminan en la migración base; se descartaron porque bloquearían las propias RPC privilegiadas. La protección efectiva es que los usuarios normales solo tienen permisos de lectura sobre membresías y permisos de escritura limitados a `display_name`/`phone` del propio perfil. La migración `202611020002_profiles_rls_recursion_fix.sql` añade `can_admin_read_profile`, una función `SECURITY DEFINER` de solo lectura que evita la recursión entre la política de `profiles` y las políticas de membresía. La función verifica que el usuario actual sea propietario/administrador activo y que el perfil consultado tenga una membresía activa en esa empresa.

## Autenticación y alta de cuentas

El registro natural se realiza por Supabase Auth; el trigger `handle_new_auth_user` crea el perfil inicial como `natural_person`. Una cuenta de domiciliario debe ser creada/invitada por el proceso seguro del servidor y añadida mediante `add_company_member`.

La empresa inicial y su propietario se crean con `create_company_with_owner`, que solo acepta `service_role` o una llamada interna sin usuario autenticado. El operador autorizado debe ejecutar esa función desde un backend protegido; nunca desde el navegador o la app móvil. No se incluye ni se configura ninguna clave en este repositorio.

## RLS y operaciones

RLS está habilitado en todas las tablas privadas. Las funciones `is_company_admin`, `is_company_member` e `is_assigned_courier` son `SECURITY DEFINER`, usan `search_path` vacío y consultan el usuario de sesión. Las políticas limitan lectura por empresa, por asignación o por propietario personal.

Las tablas de pedidos, asignaciones y eventos no dan permisos de escritura directa a `authenticated`; los cambios pasan por RPC. Las RPC verifican membresía y actor, cambian datos e insertan eventos dentro de la misma transacción. La reasignación cierra la asignación anterior antes de insertar la nueva. `deactivate_courier` cierra asignaciones, registra desasignaciones y luego desactiva la membresía.

Transiciones empresariales implementadas: `pending → picked_up → in_transit → delivered/not_delivered`; administración también puede cancelar un pedido abierto. La no entrega requiere motivo y `other` exige observación. Pedidos personales solo admiten `pending` y `cancelled`.

## Bloqueo de cuentas y sesiones Supabase Auth

El Custom Access Token Hook `reject_inactive_auth_user(event jsonb)` se encuentra habilitado para Supabase local en `supabase/config.toml` y actualizado por la migración `202611020003_auth_token_claims.sql`. GoTrue lo ejecuta antes de emitir un token y durante su renovación.

El hook devuelve HTTP 403 si no existe un perfil activo; si la cuenta es empresarial pero no tiene una membresía activa en una empresa activa; si una persona natural conserva una membresía empresarial; o si el tipo/claims no son válidos. Los JWT admitidos reciben `app_metadata.logistica` con `profile_id`, `account_type`, `role` y `company_id`. El `role` estándar superior de Supabase sigue siendo `authenticated`.

El hook usa `SECURITY DEFINER` para leer el estado necesario pese al RLS. La función fija `search_path` vacío, califica sus referencias y solo concede `EXECUTE` a `supabase_auth_admin`; revoca el permiso a `PUBLIC`, `anon` y `authenticated`. No añade permisos de lectura a las apps ni sustituye las políticas RLS.

Un token de acceso que ya se emitió sigue siendo criptográficamente válido hasta su expiración. El hook bloquea nuevos inicios/renovaciones; RLS y RPC consultan el perfil/membresía activos y cortan el acceso a las filas protegidas inmediatamente. La prueba con GoTrue local verificó un JWT anterior a la desactivación: RLS no devolvió el perfil y el endpoint de renovación rechazó la sesión. La app vuelve a verificar al abrirse o reanudarse.

Para la descripción del claim y del flujo de cookies/AsyncStorage, consulta [`autenticacion-y-sesiones.md`](autenticacion-y-sesiones.md). En Supabase alojado no se habilitó ningún hook ni se conectó ningún proyecto remoto.
## Entorno y comandos locales en Windows

Comprobado el 2 de noviembre de 2026: Docker Desktop/Engine responde, Node.js `v26.13.0` y Supabase CLI local `2.122.0` están disponibles. `docker.exe` no aparece en el PATH de esta terminal; usa la ruta ya instalada solo para esta ventana de PowerShell. `supabase stop` normal conserva los volúmenes.

Al ejecutar comandos de la CLI en PowerShell, prepara el entorno del proceso:

```powershell
$env:PATH = 'C:\Users\palac\AppData\Local\Programs\DockerDesktop\resources\bin;' + $env:PATH
$env:SUPABASE_TELEMETRY_DISABLED = '1'
$env:SUPABASE_HOME = Join-Path $PWD '.supabase-local'
```

Si el stack local está detenido, este comando inicia el proyecto local. `--ignore-health-check` evita que la CLI retire contenedores cuando un healthcheck de servicio auxiliar tarda más que su límite inicial:

```powershell
npx.cmd supabase start --ignore-health-check
```

Después, desde la raíz del monorepo, los siguientes comandos usan únicamente la base local:

```powershell
npx.cmd supabase migration list --local
npx.cmd supabase migration up --local
npx.cmd supabase test db --local
npm.cmd run test:auth:local
```

`migration up --local` aplica migraciones pendientes y no limpia la base. `test db --local` usa fixtures pgTAP transaccionales. La prueba GoTrue crea y limpia cuentas temporales. No uses `db reset`, `supabase link`, `db push`, `--linked` ni `supabase stop --no-backup` para esta validación. El registro del healthcheck se conserva en [diagnóstico local](diagnosticos/2026-11-02-inicio-local-01.md).

Los ajustes locales anteriores siguen vigentes: `[db.seed] enabled = false` porque no existe `supabase/seed.sql`, conservando la ruta configurada; `[analytics] enabled = false` sin cambiar puerto, imágenes, versiones o `project_id`.## Pruebas automatizadas

- `supabase/tests/database.test.sql`: 18 aserciones estructurales sobre tablas, columnas, índices, triggers, RLS y permisos.
- `supabase/tests/security.test.sql`: 75 pruebas de comportamiento y autorización con fixtures de dos empresas y distintos roles. Comprueba aislamiento RLS, creación/edición/cancelación, asignaciones, transiciones y motivos, desactivación, privacidad, permisos e invariabilidad del historial. Sus datos se revierten al terminar.

**Ejecutado en PostgreSQL local:** `npx.cmd supabase test db --local` pasó los dos archivos: 18 estructurales + 75 de seguridad/comportamiento = 93/93 aserciones. Para el módulo de pedidos, los fixtures validan también las operaciones de escritura contra RPC y los eventos resultantes.

**Ejecutado contra GoTrue local:** `npm.cmd run test:auth:local` aprobó 24/24 comprobaciones. Probó emisión de sesiones y claims de persona natural, propietario, administrador y domiciliario; rechazo de cuenta empresarial sin membresía y empresa suspendida; rechazo de nuevo inicio y renovación tras desactivar; y bloqueo RLS de un JWT anterior. El script eliminó las seis cuentas temporales, membresías y empresa al cerrar.

El typecheck de las tres áreas, build web, exportación del bundle Android y redirección de `/panel` sin sesión también se comprobaron. No se hizo prueba visual en navegador ni se instaló la app en Android; no hay `adb` disponible. La validación real de Auth corresponde a llamadas HTTP contra GoTrue local, no a una prueba end-to-end de las pantallas.
## Flujos

### Crear empresa y propietario

1. Un operador autorizado crea/invita la cuenta mediante el backend de Auth.
2. El perfil se crea como persona natural por defecto.
3. El operador llama `create_company_with_owner(nombre, razón_social, auth_user_id)` desde backend privilegiado.
4. La función cambia el perfil a empresarial, crea la empresa y agrega la membresía `owner` en una transacción.

### Registrar persona natural

1. La persona usa Supabase Auth desde Android.
2. El trigger crea `profiles` tipo `natural_person`.
3. Puede crear/editar/cancelar pedidos propios mediante RPC; solo los ve ella.

### Crear y desactivar domiciliario

1. Un administrador crea/invita la identidad desde backend seguro.
2. `add_company_member` crea una membresía courier y datos iniciales.
3. Administración asigna pedidos con `assign_courier` o `reassign_courier`.
4. `deactivate_courier` cierra las asignaciones activas, registra eventos y desactiva la membresía. Los pedidos quedan sin asignación.

## Límites conocidos para revisar

- El alta/invitación de usuarios depende de un endpoint de servidor aún no implementado.
- El endpoint seguro de alta empresarial e invitación de domiciliarios sigue pendiente. El hook local ya está habilitado y verificado con GoTrue; no se ha habilitado en un proyecto remoto.
- No se modela una asignación para pedidos personales, según decisión aprobada.
- No se incluye gestión contable avanzada de recaudos.






