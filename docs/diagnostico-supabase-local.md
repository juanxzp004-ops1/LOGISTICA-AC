# Diagnóstico controlado de Supabase local

Fecha: 2 de noviembre de 2026  
Proyecto: LOGÍSTICA A&C

## Resultado

La causa exacta de los estados `unhealthy` no queda identificada con la evidencia disponible. No se inició Supabase en esta revisión: la CLI eliminó los contenedores y la red al fallar anteriormente, y no se puede garantizar que una captura concurrente preserve el estado de salud antes de esa limpieza.

## Estado actual observado

- `docker` no está en el `PATH` de esta terminal. Se utilizó la ruta autorizada `C:\Users\palac\AppData\Local\Programs\DockerDesktop\resources\bin\docker.exe`.
- Docker Engine respondió a consultas de solo lectura una vez autorizadas. `docker ps -a --no-trunc` no mostró contenedores activos ni detenidos.
- Se conservaron los volúmenes `supabase_db_LOGISTICA-AC`, `supabase_edge_runtime_LOGISTICA-AC` y `supabase_storage_LOGISTICA-AC`. No se inspeccionó ni modificó su contenido.
- La red `supabase_network_LOGISTICA-AC` no aparece actualmente.
- No se borraron contenedores, imágenes, redes, volúmenes ni archivos.

## CLI e imágenes disponibles

La dependencia del proyecto y `supabase/.temp/cli-latest` indican Supabase CLI `2.122.0`. Las imágenes presentes localmente son:

| Servicio / imagen | Tag | Digest local |
| --- | --- | --- |
| `public.ecr.aws/supabase/postgres` | `17.11.0.006` | `sha256:c141fd17ac6a76c4323e90b3aee8ff1a23d2e89e547c2b963cfadc309c079cc2` |
| `public.ecr.aws/supabase/realtime` | `v2.147.1` | `sha256:b7b0ef84b69d80b9b9c2280c9e9ae0a901175d3035b6b0c3ae22fa6c48bfb272` |
| `public.ecr.aws/supabase/storage-api` | `v1.84.19` | `sha256:a0420573837ee08c0afdc9cd01f90b4b8027579da99e0b9a159fe912ef756c99` |
| `public.ecr.aws/supabase/postgres-meta` | `v0.100.0` | `sha256:145325b7e39f8ef4931d6e8cfd3f6f4d655de09d72a2ccc96d9513542c2202bd` |
| `public.ecr.aws/supabase/studio` | `2026.10.19-sha-b375769` | `sha256:7ffd263c9e13b254f2c97b716ff9bccf404b29cbe7886e6652a776b066a9840f` |
| `public.ecr.aws/supabase/edge-runtime` | `v1.77.8` | `sha256:178c041398a33ded8219344382d0672a90051d1babbf0af03425cafe20039a75` |
| `public.ecr.aws/supabase/gotrue` | `v2.197.0` | `sha256:1736a63078f5922b198c4cbe50f80ab9a2d3b54fe8b7b6cfb2e9dc5dbbc12c6b` |
| `public.ecr.aws/supabase/postgrest` | `v16.5` | `sha256:1347d7552b88f17832912c06afbf7c43209af6eeeb60834b04aae12c9bd9d5cc` |
| `public.ecr.aws/supabase/logflare` | `1.50.15` | `sha256:a82f96c8845c1bcab128cfe17b4e325943ab949b657e9629a0bcc66f1d363179` |
| `public.ecr.aws/supabase/vector` | `0.58.0-alpine` | `sha256:5dcf67db0ee378caa87f3395cb9484ebe3e97bb0334d119f2ac33116e00c5773` |
| `public.ecr.aws/supabase/mailpit` | `v1.31.3` | `sha256:ed9b00c609e77e99c79b93f1178255ebc271868920f2c69a8d166bd5634ed10d` |
| `public.ecr.aws/supabase/kong` | `2.8.1` | `sha256:1b53405d8680a09d6f44494b7990bf7da2ea43f84a258c59717d4539abf09f6d` |

Los tags identifican imágenes existentes, pero no demuestran cuál imagen usó cada contenedor del intento fallido ni permiten reproducir `docker inspect` de esos contenedores ya eliminados. No hay evidencia para cambiar CLI, tags o imágenes.

## Configuración revisada

### Semillas

`supabase/seed.sql` no existe. El seeding está desactivado temporalmente en `supabase/config.toml`:

```toml
[db.seed]
enabled = false
sql_paths = ["./seed.sql"]
```

La ruta se conserva y apunta a `supabase/seed.sql`. Esta medida evita intentar cargar una semilla ausente y es reversible al cambiar `enabled` cuando el archivo esté preparado. La falta de seed no se ha demostrado como causa de los healthchecks.

### Analytics

`[analytics] enabled = false` temporalmente. El registro anterior advierte que Analytics en Windows requiere exponer Docker en `tcp://localhost:2375`; ese puerto no se habilitó. Esta configuración local evita requerirlo y no se ha demostrado que corrija los healthchecks de Realtime, Storage, `pg_meta` o Studio. Se puede revertir a `true` cuando Analytics local se necesite y el entorno esté configurado para ello.

### Identificador y versiones

No se modificó `project_id = "LOGISTICA-AC"`, ni las versiones. Realtime pudo resolver el host PostgreSQL con ese nombre, así que el registro no demuestra que el identificador sea la causa.

## Evidencia de la ejecución anterior

El archivo `diagnostico-supabase.txt` conserva lo siguiente:

- Realtime: `Connected to Postgres database` y `Tenant set-up successfully`.
- Studio: Next.js informó `Ready`.
- La CLI terminó reportando Realtime, Storage, `pg_meta` y Studio como `unhealthy`, y luego eliminó contenedores y red.
- Los logs guardados para Storage y `pg_meta` están vacíos. Los de Studio solo incluyen el mensaje de listo. No se conservó `State.Health.Log` ni el motivo individual que hizo fallar cada comprobación.
- Los avisos de CA OTP, tablas ETS de métricas, nodos de región y host IPv4 no son por sí solos una explicación probada del fallo.
- La falta de `C:\Users\palac\.supabase\profile` aparece como error de lectura previo; la ejecución siguió hasta lanzar los servicios. No hay evidencia de que ese perfil local sea requisito de Docker o de la base local.

Por lo tanto, no se puede identificar cuál servicio falló primero ni citar el error exacto de sus healthchecks.

## Estado de la migración del proyecto

No hay evidencia concluyente de que `202611020001_core_schema_auth_rls.sql` se aplicara. Los mensajes `Migrations already up` y `Finished applying 0 migrations` en el registro corresponden explícitamente a las migraciones internas del tenant de Realtime, no al historial de migraciones del proyecto. Los logs de PostgreSQL y el estado persistente de `supabase_migrations.schema_migrations` no se conservaron/consultaron. No ejecutar `db reset` para averiguarlo: existe el volumen local de base de datos.

## Siguiente paso seguro

No ejecutar otro `supabase start` todavía. Antes se necesita una estrategia comprobable que impida la limpieza automática y capture el estado completo de cada contenedor (`docker inspect`, incluidos `State.Health.Log`, `Config.Image` e `Image`), `docker ps -a` y logs individuales antes de que termine el proceso. La estrategia debe probarse sin conectarse al volumen existente ni alterar contenedores o datos. Si no se puede garantizar esa retención, detenerse y conservar el estado actual.

Una vez que se cuente con esa protección, plantear una sola ejecución controlada con la captura preparada. No usar `db reset`. Solo después de conservar evidencias y confirmar el estado del volumen se debe investigar la migración.

## Resultado de esta revisión

- Inicio de Supabase: no ejecutado.
- Migración del proyecto: estado desconocido; no afirmada como aplicada.
- Pruebas: no ejecutadas.
- Causa de `unhealthy`: pendiente de evidencia individual de healthchecks.
- Cambios a configuración: se desactivaron temporalmente el seeding y Analytics; se conservó la ruta `./seed.sql`.

## Actualización posterior — 2 de noviembre de 2026

El diagnóstico de inicio que sigue a esta nota captura un único arranque controlado y corrige la incertidumbre anterior: PostgreSQL terminó recuperación automática, y todos los servicios con healthcheck quedaron `healthy`. La causa observada fue lentitud temporal de arranque/readiness (puertos aún cerrados, timeouts de 2 s y tareas internas de Storage), agravada por una parada automática previa de la CLI; no se identificó un error fatal de `config.toml`, ni incompatibilidad de versiones. La migración base aparece aplicada localmente y las pruebas automatizadas posteriores están registradas en [`base-de-datos-y-seguridad.md`](base-de-datos-y-seguridad.md).
