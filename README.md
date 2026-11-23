# LOGÍSTICA A&C

**CONEXIÓN EXACTA, ENTREGA PERFECTA.**

LOGÍSTICA A&C es una plataforma de gestión logística con una web empresarial y una aplicación Android conectadas a un backend compartido.

## Estado actual

Este monorepo incluye el esquema y la seguridad de Supabase, autenticación compartida y el módulo inicial de pedidos empresarial y personal. Las claves públicas de desarrollo están en archivos locales ignorados por Git. No se ha conectado ningún proyecto remoto.

## Estructura

- `apps/web/`: plataforma empresarial con Next.js.
- `apps/mobile/`: aplicación Android con Expo y React Native.
- `packages/shared/`: tipos, validaciones y reglas compartidas.
- `supabase/migrations/`: esquema, políticas RLS y Auth Hook versionados.
- `supabase/tests/`: pruebas pgTAP de estructura y seguridad.
- `docs/`: decisiones, arquitectura y procedimientos locales.
- `AGENTS.md`: reglas, roles y alcance del producto.

## Autenticación y seguridad

Web y Android usan el mismo Supabase Auth. La web conserva la sesión en cookies, valida `/panel` con Next.js Proxy y comprueba perfil, membresía y empresa activa en el servidor. Android conserva la sesión con AsyncStorage, la revalida al reanudarse y permite el registro público solo de personas naturales.

El Custom Access Token Hook local rechaza perfiles ausentes/inactivos y cuentas empresariales sin membresía/empresa activa. Añade claims de perfil, rol y empresa a `app_metadata.logistica`; RLS continúa siendo la autoridad del acceso a datos.

El módulo de pedidos reutiliza RPC con autorización y auditoría en PostgreSQL. La web permite gestionar pedidos empresariales y la app Android diferencia domiciliarios y personas naturales. En PostgreSQL local se ejecutaron 93/93 aserciones pgTAP. Typecheck, build web y exportación Android finalizaron correctamente. No se hizo recorrido visual/e2e con un navegador o Android físico/emulado (no hay `adb` disponible). Consulta [`docs/inicio-aplicaciones.md`](docs/inicio-aplicaciones.md) y [`docs/base-de-datos-y-seguridad.md`](docs/base-de-datos-y-seguridad.md) para reglas y límites.

## Desarrollo

Consulta [`docs/inicio-aplicaciones.md`](docs/inicio-aplicaciones.md) para dependencias, pantallas y comandos. El alta de empresas e invitación de domiciliarios necesita un backend seguro todavía pendiente.

Las variables locales se guardan en `apps/web/.env.local` y `apps/mobile/.env`, excluidas por `.gitignore`. Nunca coloques la clave `service_role` o una clave secreta en las aplicaciones.


