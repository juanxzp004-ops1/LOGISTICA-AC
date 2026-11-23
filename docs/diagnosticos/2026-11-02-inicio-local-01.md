# Diagnóstico local de Supabase — 2 de noviembre de 2026

Proyecto: LOGÍSTICA A&C  
Entorno: Windows, PowerShell, Docker Desktop, Supabase CLI 2.122.0.

## Resultado comprobado

Se realizó un solo inicio controlado con `supabase start --debug --ignore-health-check`. El flag evitó que los primeros fallos temporales de readiness finalizaran la CLI y limpiaran los contenedores antes de completar el arranque. No se ejecutó `db reset`; no se borraron contenedores, redes, volúmenes ni datos; no hubo conexión remota. Los volúmenes locales existentes se conservaron.

Al terminar, todos los servicios que tienen healthcheck estaban `healthy`: PostgreSQL, Auth, Kong, Mailpit, Realtime, REST, Storage, `pg_meta` y Studio. Edge Runtime estaba en ejecución sin healthcheck. Docker Engine respondió en su named pipe local. Supabase CLI 2.122.0 usó las etiquetas de imagen que ya estaban descargadas; no se cambiaron versiones ni tags.

## Causa raíz de los healthchecks iniciales

Los fallos que parecían definitivos fueron readiness checks transitorios durante un arranque frío lento. PostgreSQL primero ejecutó recuperación automática tras un cierre previo interrumpido y solo después aceptó conexiones. Servicios que dependen de él tardaron en inicializarse y aplicar tareas internas. Los healthchecks empezaron a consultar sus puertos antes de que los procesos escucharan.

Mensajes de healthcheck observados:

- PostgreSQL: `127.0.0.1:5432 - rejecting connections` mientras terminaba la recuperación.
- Realtime: timeout de 2 s y `connection refused` en `127.0.0.1:4000` antes de iniciar su endpoint.
- Storage: `wget: can't connect to remote host (127.0.0.1): Connection refused` en el puerto 5000 antes de sus migraciones internas y del mensaje `Server listening`.
- `pg_meta`: timeout de 2 s y `ECONNREFUSED` en el puerto 8080 antes de escuchar en 8080/8081.
- Studio: `ECONNREFUSED` en `127.0.0.1:3000` y timeouts mientras completaba el inicio y sus comprobaciones internas.

Storage terminó sus migraciones internas (`vector_store`) y luego escuchó en el puerto 5000. Studio informó `Next.js Ready`; Realtime se conectó a PostgreSQL y registró `Tenant set-up successfully`. Estos registros confirman inicialización tardía, no una falla fatal de configuración.

La CLI anterior detenía servicios al exceder healthchecks y dejó PostgreSQL con un cierre incompleto. Eso provocó la recuperación automática observada en el siguiente inicio, aumentando el tiempo del arranque frío. No se encontró evidencia de incompatibilidad entre la CLI y las imágenes.

## Perfil, seed y Analytics

El error de lectura de `%TEMP%\LOGISTICA-AC-supabase-cli-local\profile` fue secundario: la CLI continuó y pudo gestionar el stack local. No fue la causa de la indisponibilidad de los servicios.

`supabase/seed.sql` no existe; `[db.seed] enabled = false` está puesto temporalmente y conserva `sql_paths = ["./seed.sql"]`. Analytics local está desactivado con `[analytics] enabled = false`; no se habilitó el puerto Docker 2375. Ninguna de esas condiciones explicó por sí sola los fallos de Storage/Studio/Realtime.

## Migraciones

`supabase migration list --local` confirmó `202611020001` aplicado. Después de corregir la recursión RLS, `supabase migration up --local` aplicó `202611020002_profiles_rls_recursion_fix.sql`. No se ejecutó reset. La comprobación pgTAP posterior pasó las 48 aserciones. El historial de migración local es la evidencia; no se inspeccionó ni modificó ningún proyecto remoto.

## Siguiente comando local

Con Docker Desktop iniciado y desde la raíz del repositorio:

```powershell
npx.cmd supabase migration list --local
npx.cmd supabase test db --local
```

Para aplicar una nueva migración pendiente solo en esta instancia local: `npx.cmd supabase migration up --local`. No usar `db reset`, `link`, `db push` ni `--linked` para esta validación.
