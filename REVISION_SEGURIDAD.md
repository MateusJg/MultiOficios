# Revisión de seguridad — versión de trabajo

Esta entrega contiene cambios de código, **no está validada para producción**.

## Cambios
- Eliminadas las contraseñas administrativas fijas del servidor.
- Restringido acceso sin credenciales a técnicos de demostración en producción.
- Cada contrato nuevo entrega un token de acceso privado; el frontend lo conserva en el almacenamiento del navegador.
- Listado y modificaciones de contratos filtran por autorización del técnico, administrador o token del contrato.
- Reversión simulada de pagos reservada al administrador.
- Lectura de chat, marcación de lectura y alias restringidos a sesiones autorizadas.
- Prohibido enviar mensajes declarando rol administrador sin token.

## Limitaciones críticas pendientes
- **Chat de clientes sin cuenta:** la lectura ahora exige sesión de técnico o administrador. Se necesita implementar una credencial de cliente por conversación y migrar el flujo existente antes de desplegar.
- **Chat de demostración:** el acceso sin contraseña se bloquea en producción.
- **Contratos anteriores:** no poseen token de cliente; requieren migración segura para recuperar acceso.
- **Alias:** la autorización por rol no comprueba todavía la propiedad de cada clave; requiere rediseñar las claves asociadas al técnico.
- **Pagos:** la iniciación y la vinculación del pago simulado todavía requieren pruebas de titularidad y concurrencia.
- No se han ejecutado pruebas de integración, navegador, PostgreSQL ni compilación completa; no sustituir la versión productiva.

Se recomienda continuar con la implementación de sesiones anónimas seguras para clientes, credenciales de conversación y pruebas automatizadas antes de desplegar.
