
# LOGÍSTICA A&C — Instrucciones del proyecto

## 1. Identidad del proyecto

Nombre: LOGÍSTICA A&C

Eslogan: CONEXIÓN EXACTA, ENTREGA PERFECTA.

Objetivo: construir una plataforma profesional de gestión logística y domicilios, compuesta por una plataforma web empresarial y una aplicación móvil Android.

El producto debe ser real, funcional, seguro y preparado para crecer. No construir solamente prototipos visuales.

## 2. Forma de trabajo

- El propietario del proyecto es principiante en programación.
- Explicar los pasos en español claro.
- Trabajar por etapas pequeñas y verificables.
- Antes de realizar cambios importantes, explicar qué se va a hacer.
- No modificar archivos innecesarios.
- No eliminar archivos ni configuraciones sin autorización.
- No instalar dependencias sin explicar su propósito.
- No inventar funcionalidades que no estén definidas.
- No avanzar a la siguiente etapa hasta verificar la anterior.
- Mantener el código organizado, legible y mantenible.
- Ejecutar comprobaciones después de cada etapa.

## 3. Arquitectura tecnológica

Tecnologías previstas:

- Plataforma web: Next.js y React.
- Aplicación Android: React Native con Expo.
- Lenguaje: TypeScript.
- Backend y base de datos: Supabase y PostgreSQL.
- Autenticación: Supabase Auth.
- Seguridad de datos: Row Level Security (RLS).
- Actualizaciones: Supabase Realtime.
- Notificaciones push: Firebase Cloud Messaging.
- Navegación: enlaces a Google Maps y Waze.
- WhatsApp: enlaces wa.me.
- Control de versiones: Git y GitHub.
- Despliegue web: Vercel.

La web y la aplicación móvil compartirán el backend y la base de datos.

No crear dos sistemas de autenticación o bases de datos independientes.

## 4. Modelo de usuarios

### Empresarial

- Propietario: administrador principal de la empresa.
- Administradores adicionales: creados y autorizados por el propietario.
- Domiciliarios: empleados creados por la empresa.

El propietario puede crear, editar, desactivar y asignar permisos a administradores.

Los negocios deben funcionar como espacios independientes (multiempresa).

Ninguna empresa puede consultar los datos de otra.

### Persona natural

- Puede registrarse desde la aplicación Android.
- Puede crear sus propios pedidos.
- Puede consultar exclusivamente sus propios pedidos e historial.
- No tiene acceso al panel empresarial.
- No puede administrar domiciliarios ni empresas.

### Domiciliario

- Su cuenta es creada por una empresa.
- No existe registro libre de domiciliarios.
- Solo puede consultar pedidos asignados a él.
- Puede actualizar los estados permitidos.
- Puede consultar su historial.
- Puede abrir Maps, Waze y WhatsApp.
- No puede crear pedidos ni administrar usuarios.
- Una cuenta desactivada no puede iniciar sesión ni recibir nuevas asignaciones.

## 5. Gestión de pedidos

Cada pedido puede contener:

- Cliente.
- Teléfono.
- Dirección.
- Barrio y ciudad.
- Indicaciones adicionales.
- Descripción del pedido.
- Valor a cobrar, cuando corresponda.
- Modalidad y estado de pago.
- Domiciliario asignado.
- Fecha de creación y actualización.
- Historial de movimientos.

Estados:

1. Pendiente.
2. Recogido.
3. En camino.
4. Entregado.
5. No entregado.
6. Cancelado.

Motivos de no entrega:

- Cliente no responde.
- Cliente ausente.
- Dirección incorrecta.
- Cliente rechaza el pedido.
- Problemas con el producto.
- Otro: observación obligatoria.

Registrar todos los cambios con fecha, hora y usuario responsable.

Registrar las reasignaciones.

El domiciliario asignado es el único que puede actualizar su pedido.

Los administradores autorizados pueden crear, editar, cancelar y reasignar pedidos.

No eliminar definitivamente pedidos: conservar historial y cancelaciones.

## 6. Plataforma web empresarial

Módulos:

- Dashboard.
- Pedidos.
- Domiciliarios.
- Listado de domiciliarios.
- Estado de domiciliarios.
- Asignación y carga.
- Administradores.
- Historial.
- Reportes.
- Configuración.

La plataforma debe incluir:

- Indicadores generales.
- Búsqueda y filtros.
- Tabla de pedidos.
- Creación y edición de pedidos.
- Detalle de pedidos.
- Asignación y reasignación.
- Gestión de empleados.
- Gestión de permisos.
- Historial de actividad.

La plataforma web es exclusivamente para usuarios empresariales.

## 7. Aplicación Android

Dos modalidades:

1. Domiciliario empresarial.
2. Persona natural.

La aplicación tendrá interfaces y permisos diferentes según el tipo de usuario.

Los destinatarios de los pedidos no tendrán cuentas ni enlaces de seguimiento en la primera versión.

## 8. Seguridad

- Implementar Row Level Security en Supabase.
- Aislar los datos de cada empresa.
- Proteger los pedidos de personas naturales.
- Validar permisos en el backend, no solamente en la interfaz.
- No almacenar contraseñas manualmente.
- No exponer claves privadas ni secretos.
- Nunca colocar la clave service_role de Supabase en el frontend.
- Utilizar variables de entorno.
- No subir archivos .env al repositorio.
- Validar todas las operaciones sensibles en el servidor.

## 9. Identidad visual

Colores corporativos:

- Azul marino oscuro.
- Naranja.
- Celeste/cyan.
- Blanco.

Estilo:

- Profesional.
- Moderno.
- Limpio.
- Empresarial.
- Fácil de utilizar.

Menú lateral azul oscuro.
Botones principales naranjas.
Acentos celestes.
Tarjetas blancas.

Respetar el logotipo y el eslogan oficial.

Evitar interfaces genéricas o diseños improvisados.

## 10. Alcance de la primera versión (MVP)

Incluir:

- Autenticación.
- Multiempresa.
- Roles y permisos.
- Gestión de pedidos.
- Asignación de domiciliarios.
- Actualización de estados.
- Historial.
- Dashboard básico.
- Aplicación Android para domiciliarios.
- Registro y pedidos de personas naturales.

Dejar para fases posteriores:

- GPS en vivo.
- Fotografías como evidencia.
- Firma digital.
- Seguimiento público para clientes.
- Notificaciones al destinatario.
- Gestión avanzada de recaudos.
- Funcionamiento offline avanzado.

## 11. Reglas de desarrollo

- Construir primero una base sólida.
- Diseñar la base de datos antes de implementar funcionalidades dependientes de ella.
- Crear migraciones para cambios de base de datos.
- Documentar decisiones importantes.
- Utilizar componentes reutilizables.
- Manejar errores correctamente.
- No simular operaciones reales con datos falsos en producción.
- Preparar pruebas para las funciones críticas.
- Mantener Git organizado.
- No publicar cambios sin autorización del propietario.

## 12. Primera tarea

Antes de escribir código:

1. Inspeccionar la carpeta del proyecto.
2. Confirmar que el repositorio Git corresponde exclusivamente a LOGÍSTICA A&C.
3. Presentar una propuesta de estructura de carpetas.
4. Explicar las etapas de desarrollo.
5. Identificar las dependencias necesarias.

No crear todavía la aplicación ni instalar dependencias.

Esperar la aprobación del propietario antes de iniciar la implementación.
