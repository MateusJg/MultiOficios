# MultiOficios

**Documentación técnica y funcional — 23 de noviembre de 2026 (paquete sincronizado para Docker local)**

MultiOficios es una aplicación web progresiva (PWA) que conecta clientes con técnicos independientes de diferentes oficios. Los clientes pueden publicar solicitudes sin crear una cuenta; los técnicos acceden mediante su perfil. Incluye catálogo de servicios, geolocalización, propuestas, chat, contratación, seguimiento y pagos de demostración.

> **Estado del proyecto:** desarrollo y pruebas. Los pagos son simulados: no se transfieren fondos ni existe custodia fiduciaria o póliza de seguro real. Verificar compilación, seguridad y funcionamiento integral antes de publicar en producción.

## 1. Arquitectura y tecnologías

| Componente | Tecnología |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| PWA | `vite-plugin-pwa` |
| Backend | Node.js, Express 4, TypeScript |
| Persistencia | PostgreSQL 16 en Docker; soporte alternativo de MySQL en el código |
| Geolocalización | Leaflet, OpenStreetMap y cálculo de distancias |
| Contenedores | Docker Compose, Nginx y, en producción, Caddy para HTTPS |

El frontend consume rutas `/api/*`. Las solicitudes y conversaciones se guardan en el almacenamiento persistente del backend.

## Experiencia de usuario y recuperación de solicitudes

- El centro de avisos dentro de «Gestión de necesidades» muestra mensajes sin leer y propuestas de solicitudes del cliente, y mensajes pendientes para el técnico. Se alimenta de las consultas periódicas existentes; no utiliza notificaciones push ni envía mensajes fuera de la aplicación.
- Los filtros de categoría, servicio y estado del tablero técnico se conservan durante la pestaña activa. Se puede ordenar por antigüedad o urgencia y limpiar los filtros.
- El cliente sin cuenta puede recuperar una solicitud **solo si conserva el identificador UUID y el código privado** recibido al publicarla. «Recuperar solicitud» valida ambos en el servidor antes de registrar el acceso en el navegador actual. No permite recuperar mediante nombre o teléfono.
- El código privado concede acceso a la solicitud: debe guardarse en lugar seguro, no compartirse y no incluirse en capturas públicas. El dispositivo debe ser de confianza; el navegador guarda la credencial localmente. No se ha implementado recuperación de códigos perdidos.
- La interfaz de avisos, recuperación y filtros utiliza controles adaptables para pantallas móviles.

## 2. Funcionalidades del cliente

- Consultar categorías, servicios y técnicos disponibles.
- Publicar una necesidad sin registro, indicando nombre, categoría, servicio específico, descripción, ubicación y modalidad.
- Consultar y gestionar solicitudes desde «Mis solicitudes» mediante una credencial privada almacenada en el navegador.
- Revisar interesados, propuestas, materiales, duración, condiciones y precios; conversar con técnicos y aceptar una propuesta.
- Ver únicamente los técnicos contratados asociados a solicitudes activas en su mapa específico.
- Confirmar la recepción de un trabajo o solicitar ajustes.
- Pagar **al finalizar y aprobar** el servicio, mediante simulación de Bre-B (llaves), PSE o tarjeta.

El formulario utiliza un campo principal de **descripción del trabajo**; la aplicación genera un título breve para la tarjeta de la solicitud.

## 3. Funcionalidades del técnico

- Iniciar sesión con un perfil registrado; los perfiles de prueba requieren habilitación explícita en el entorno local.
- Consultar **todas las solicitudes abiertas**, aunque correspondan a otras categorías.
- Filtrar oportunidades por categoría, servicio, ubicación y condiciones de la solicitud.
- Manifestar interés y presentar propuestas **solo en categorías autorizadas en su perfil**. Para otras categorías, se solicita actualizar las especialidades.
- Coordinar visitas cuando sean necesarias; el servidor puede exigir registrar la visita antes de aceptar una cotización.
- Consultar «Clientes y Obras Activas», iniciar trabajos aceptados, informar la terminación y atender solicitudes de ajustes.
- Utilizar el chat privado de cada solicitud con mensajes e imágenes.

## 4. Catálogo y especialidades

El catálogo incluye las siguientes categorías: Construcción y obras civiles; Plomería y gas; Electricidad e iluminación; Pintura y acabados; Carpintería y mobiliario; Cerrajería y seguridad; Refrigeración y electrodomésticos; Tecnología y soporte; Servicios generales; Belleza, bienestar y cuidado; Automotriz y movilidad; Otros servicios especializados.

En la publicación, el desplegable **Servicio** depende de la categoría elegida. El backend valida la correspondencia categoría-servicio. Las especialidades de los técnicos deben compararse con el catálogo normalizado y no solo mediante el texto de su profesión.

## 5. Solicitudes, propuestas y finalización

1. El cliente publica una solicitud y recibe un token privado para gestionarla.
2. Los técnicos pueden verla; solo los habilitados para la categoría pueden manifestar interés.
3. El técnico registra su propuesta con actividades, materiales, duración, condiciones y precio. Si se exige visita, debe cumplirse la validación correspondiente.
4. El cliente recibe y acepta una propuesta; la solicitud se vincula al técnico seleccionado.
5. El técnico inicia el trabajo **sin obligación de depósito previo**.
6. El técnico informa que terminó; el cliente confirma la entrega o solicita ajustes.
7. Si el cliente confirma, se habilita el **pago final simulado**. La solicitud pasa a finalizada una vez registrado ese pago de demostración.

El historial de solicitudes mantiene las canceladas y finalizadas. Los datos existentes no se deben borrar al actualizar la aplicación.

## 6. Contratación única y pago simulado

La contratación nueva se inicia desde **Publicar una necesidad**. Los botones de contratación del catálogo dirigen a ese mismo formulario, mostrando como referencia el técnico consultado. La referencia **no reserva ni asigna automáticamente** al técnico: debe manifestar interés, enviar una propuesta y esperar que el cliente la acepte.

- **Solicitud → interés → propuesta → aceptación → ejecución → conformidad → pago final simulado → finalización.**
- El cliente no debe anticipar dinero para que el técnico comience una solicitud real.
- El pago final es una simulación mediante Bre-B (llaves), PSE o tarjeta; no se procesan transferencias bancarias.
- No se cobra póliza. La tarifa del 5 % del módulo histórico de demostración no debe interpretarse como un cobro real.
- Los contratos históricos de la arquitectura anterior siguen disponibles para consulta. No se fusionan ni migran automáticamente con las solicitudes.
- El endpoint heredado de contratación directa rechaza nuevas contrataciones ordinarias; las muestras heredadas requieren autenticación administrativa.

## 7. Chat y fotografías

Las solicitudes cuentan con una conversación privada por solicitud y técnico, accesible con la credencial del cliente o la sesión autorizada del técnico.

- Texto de hasta 2.000 caracteres.
- Fotografías JPEG, PNG o WebP de hasta 1 MiB por archivo.
- Mensajes almacenados con la solicitud y contadores de no leídos.
- Actualización periódica en el navegador; no equivale a notificaciones push.

Los módulos heredados de chat y contratos pueden contener conversaciones históricas independientes. **No se han migrado ni eliminado esos mensajes**; una futura consolidación de históricos requerirá asociar de forma segura contratos, solicitudes y participantes.

## 8. Mapas y cobertura

La zona autorizada se define por los siguientes límites geográficos:

| Límite | Coordenada |
|---|---:|
| Norte | 4.950000 |
| Sur | 4.480000 |
| Oeste | -74.300000 |
| Este | -74.000000 |

No se utiliza la antigua ubicación fija de referencia. El mapa debe restringir su desplazamiento y zoom a estos límites. El filtro de distancia elegido por el usuario es independiente de la cobertura geográfica. El mapa de contratados muestra **ubicaciones profesionales registradas**, no GPS en tiempo real.

La validación de sectores escritos libremente requiere pruebas adicionales para evitar publicaciones fuera del área admitida.

## 9. API principal

| Método y ruta | Función |
|---|---|
| `GET /api/catalogo` | Consultar categorías y servicios |
| `GET /api/necesidades` | Consultar solicitudes disponibles |
| `POST /api/necesidades` | Publicar necesidad |
| `GET /api/necesidades/:id/gestion` | Consultar gestión privada del cliente |
| `POST /api/necesidades/:id/interes` | Manifestar interés |
| `PATCH /api/necesidades/:id/visita` | Gestionar visita |
| `POST /api/necesidades/:id/propuestas` | Enviar propuesta |
| `POST /api/necesidades/:id/seleccionar` | Aceptar propuesta |
| `PATCH /api/necesidades/:id/avance` | Registrar avance o entrega |
| `GET /api/necesidades/:id/tecnico-asignado` | Consultar técnico contratado |
| `GET/POST /api/necesidades/:id/conversacion/:technicianId` | Consultar o enviar mensajes |

También existen rutas de administración, contratos, galería y pagos simulados. Consultar `server.ts` para los parámetros y controles de autorización vigentes.

## 10. Instalación local y verificación

Requiere Docker Engine o Docker Desktop con Docker Compose.

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 backend
```

Configuración local habitual: frontend `http://localhost:8081`, API en el puerto `5001` del host y PostgreSQL en `127.0.0.1:5433`. Comprobar los puertos reales en `docker-compose.yml`.

Para verificar el proyecto desde un entorno con Node y dependencias disponibles:

```bash
npm ci
npm run lint
npm run build
```

**No se certifica una compilación exitosa ni pruebas funcionales completas de esta versión.** Validar en navegador los dos modos, filtros, propuestas, chat, mapas, contratación, aprobación y pagos simulados.

## 11. Despliegue en VPS y conservación de datos

El proyecto incluye `docker-compose.prod.yml`, `Caddyfile` y scripts de inicialización, despliegue, respaldo y restauración en `scripts/`. Para producción, configurar dominio, HTTPS, variables de entorno y contraseñas seguras.

Antes de actualizar, crear un respaldo de PostgreSQL y conservar `.env`, volúmenes y archivos de respaldo. Una reconstrucción normal de contenedores no debe eliminar el volumen de la base de datos.

```bash
# No ejecutar este comando si se desean conservar los datos:
# docker compose down -v
```

En producción, utilizar los scripts y el archivo Compose correspondientes al despliegue real. Verificar el endpoint `/api/health` y los registros del backend después de actualizar.

## 12. Seguridad y limitaciones

- Las solicitudes del cliente se protegen con tokens privados; si el navegador pierde su almacenamiento, la recuperación segura de acceso requiere desarrollo adicional.
- El backend debe comprobar sesión y categoría del técnico en cada operación sensible; ocultar botones en el frontend no basta.
- Los accesos de demostración deben permanecer desactivados en producción pública (`ENABLE_DEMO_LOGIN` no habilitado).
- Las fotografías y mensajes privados requieren controles de acceso y políticas de retención; almacenar imágenes Base64 en PostgreSQL incrementa el uso de espacio.
- La plataforma no procesa pagos reales, no retiene fondos, no proporciona una póliza y no sustituye las obligaciones legales o de riesgos laborales que correspondan.
- Realizar pruebas de autenticación, autorización, concurrencia, persistencia, seguridad y restauración de respaldos antes de producción.

Para la evaluación especializada de riesgos, consultar `REVISION_SEGURIDAD.md`.

## 13. Verificación antes del despliegue

1. Desde el catálogo, elegir «Contratar»: debe abrirse el formulario de solicitud, no una pasarela de custodia.
2. Publicar la necesidad y verificar que el token privado permita abrir «Mis solicitudes».
3. Iniciar sesión como técnico autorizado, manifestar interés y presentar propuesta.
4. Aceptar la propuesta como cliente; verificar que aparezca en «Clientes y Obras Activas».
5. Abrir la conversación desde ambas vistas y comprobar que se comparten los mensajes.
6. Iniciar, terminar, confirmar la entrega y registrar el pago final simulado.
7. Intentar usar `/api/obras/contratar` sin ser una muestra: debe responder HTTP 410.
8. Confirmar que los contratos históricos siguen visibles y que PostgreSQL conserva sus registros.

**Validación del paquete:** verificación de integridad ZIP y comprobaciones estáticas de rutas. No se pudo compilar TypeScript ni ejecutar Docker en este entorno porque faltan dependencias npm en la caché local. Antes de producción, ejecutar `npm ci`, `npm run lint`, `npm run build` y pruebas de integración con una copia de la base de datos.

## Datos privados de recuperación de solicitudes

Al publicar una solicitud, el cliente recibe una tarjeta de confirmación con el identificador y el código privado de acceso. Ambos pueden copiarse por separado; el código aparece oculto de forma predeterminada. La tarjeta puede ocultarse manualmente.

Mientras conserve el acceso en el navegador original, puede abrir **Mis datos de recuperación** en cada solicitud para consultar, mostrar u ocultar y copiar sus credenciales. Desde otro navegador, el botón **Recuperar solicitud** permite introducir ambos valores y verificarlos con el servidor antes de restablecer el acceso local.

El código privado concede acceso a la solicitud, por lo que debe tratarse como una contraseña. No debe enviarse por chats públicos ni incluirse en capturas. Si se pierden el código y el navegador que lo guardaba, no existe recuperación alternativa. No se enviarán credenciales por correo o SMS y no se requiere registro de clientes.

Esta mejora utiliza el mecanismo de tokens ya existente, sin modificar la estructura de PostgreSQL.


## Confianza y control (Fase 3)

### Evidencias fotográficas
El técnico contratado puede adjuntar fotografías de **antes**, **durante** y **después** en «Clientes y Obras Activas». Solo admite JPG, PNG o WebP, máximo **1 MiB por archivo** y **12 fotografías por solicitud**. Se comprueban extensión MIME, firma y tamaño en el servidor. El cliente puede consultar las evidencias desde «Mis solicitudes». Las imágenes se conservan en los registros de solicitudes existentes y **no se publican en el catálogo**. Por el momento, este almacenamiento en base64 es apropiado para demostración, no para cargas masivas.

### Valoraciones verificadas
Solo el cliente que conserva el código privado de una solicitud **finalizada con pago simulado registrado** puede valorarla una vez, con 1 a 5 estrellas y un comentario opcional. No se admiten valoraciones anónimas de personas que no contrataron. Estas valoraciones se reflejan en los indicadores administrativos de solicitudes; no se reemplaza automáticamente la calificación pública histórica de los perfiles de ejemplo.

### Incidencias y reclamaciones
El cliente puede abrir una reclamación cuando ya exista un técnico contratado. Solo se admite una reclamación sin resolver por solicitud. El administrador puede revisar las reclamaciones en **Administración → Métricas**, escribir una resolución y marcarlas como resueltas. La reclamación no realiza pagos ni reembolsos automáticamente.

### Indicadores administrativos
El panel de métricas incluye solicitudes totales, abiertas y finalizadas, trabajos con técnico y con evidencias, valoraciones y promedio, incidencias pendientes y pagos simulados. Estos indicadores se calculan sobre las solicitudes persistidas y requieren una sesión de administrador.

### Seguridad, datos y despliegue
Los endpoints de control usan el código privado del cliente o la sesión firmada del técnico seleccionado; las acciones administrativas requieren autenticación de administrador. No se modificaron los esquemas de PostgreSQL ni los archivos Compose. Se añadieron campos opcionales a los documentos de solicitudes existentes. Antes de actualizar, respalda PostgreSQL. No uses `docker compose down -v`.

**Validación:** se comprobó la sintaxis de los archivos TypeScript/TSX modificados y la integridad del ZIP. No se completó la compilación integral porque faltan las dependencias de Node (`@types/node`) en el entorno de revisión. Las pruebas funcionales en Docker siguen pendientes.

## Simulación completa de pagos (Fase 4)

Las solicitudes reales, después de la aprobación de la entrega, permiten seleccionar Bre-B (llaves), PSE o tarjeta y un **escenario ficticio**: aprobado, rechazado o pendiente. Cada intento se conserva en el historial privado de la solicitud (máximo 100 intentos). Los intentos rechazados o pendientes **no** finalizan la solicitud y permiten reintentar. Solo un pago simulado aprobado finaliza la solicitud y genera un comprobante de demostración.

El comprobante muestra la referencia, fecha, medio y valor y se marca expresamente «DOCUMENTO DE PRUEBA · SIN VALIDEZ BANCARIA». No existe pasarela bancaria real, retención de fondos ni póliza. El acceso al comprobante mediante API requiere el código privado del cliente o autorización del técnico contratado. Los contratos heredados no se migran ni se mezclan con las solicitudes reales.

### Pruebas integrales sugeridas en Docker

1. Respaldar PostgreSQL y ejecutar `docker compose up -d --build` sin eliminar volúmenes.
2. Publicar una solicitud y recuperar su acceso con identificador y código privado.
3. Manifestar interés con un técnico de categoría válida; verificar que otro técnico solo pueda visualizar.
4. Enviar y aceptar propuesta; verificar el chat privado y las evidencias.
5. Iniciar, terminar y confirmar entrega; comprobar el estado «Pendiente de pago».
6. Simular un pago rechazado y otro pendiente; confirmar que la solicitud no se finaliza.
7. Simular pago aprobado; comprobar que aparece comprobante y el historial conserva los intentos.
8. Verificar que un segundo pago sea rechazado y que otro cliente no pueda acceder a los datos privados.
9. Revisar logs y confirmar persistencia de los datos después de reiniciar contenedores.

Estas pruebas son un procedimiento de aceptación, no una afirmación de que hayan sido ejecutadas en este entorno.

## Comprobante imprimible de pago simulado

Desde una solicitud con pago ficticio aprobado, el cliente puede pulsar **Imprimir comprobante de prueba**. Se abre una página independiente y preparada para impresión en tamaño A4, con referencia, fecha, importe, medio de pago, cliente, técnico, servicio e identificador de solicitud. El botón **Imprimir o guardar como PDF** utiliza el diálogo de impresión del navegador. No imprime la página completa de MultiOficios ni expone el código privado de recuperación.

El documento identifica claramente que es una **simulación sin validez bancaria**, que no certifica movimientos de dinero y que no incluye póliza. No se alteran los datos de pago existentes ni los esquemas de PostgreSQL. Si el navegador bloquea la ventana emergente, el cliente debe permitir ventanas emergentes para el sitio.

## Centro de Control Administrativo (Fase 5)

Desde **SUPERADMIN → Métricas**, el Centro de Control ofrece: resumen de solicitudes reales, obras en ejecución y finalizadas, importes ficticios aprobados, saldo nominal pendiente, fotografías y filtros por estado o texto. El administrador puede abrir el expediente de cada obra y consultar evidencias privadas, incidencias y valoración, así como exportar CSV de obras, pagos simulados, clientes y técnicos.

La sección **Pagos simulados** registra intentos aprobados, rechazados y pendientes de la Fase 4. Los contratos históricos del módulo heredado no se fusionan con las solicitudes reales. **Los abonos parciales aún no están implementados**: no se presentan como movimientos reales ni se permite al administrador inventar o alterar registros. El saldo es orientativo. El histórico de clientes se agrupa por nombre únicamente como índice aproximado, porque los clientes no están obligados a registrarse; no es una identidad verificada.

Los endpoints `/api/admin/centro-control` y `/api/admin/centro-control/obra/:id` requieren un token SUPERADMIN firmado y vigente. El listado excluye códigos de acceso, mensajes privados e imágenes completas; las fotografías se consultan solamente al abrir el expediente autorizado. El panel no modifica datos de PostgreSQL ni ejecuta movimientos financieros. No se incorporó ninguna pasarela bancaria real ni póliza.

Para validar: iniciar sesión SUPERADMIN, abrir Métricas, filtrar una solicitud, consultar su expediente y fotografías, comprobar pagos ficticios y exportar CSV; cerrar sesión y verificar que ambos endpoints devuelven 403 sin autorización. Respaldar PostgreSQL antes de actualizar y reconstruir con `docker compose up -d --build`, sin eliminar volúmenes.

## Fase 5 ampliada: abonos simulados e identificación revisada

- El cliente propietario de una solicitud con técnico seleccionado puede registrar **abonos ficticios** con Bre-B, PSE o tarjeta. El servidor valida enteros positivos y que la suma de abonos aprobados no exceda el precio de la propuesta. Los intentos rechazados o pendientes no disminuyen el saldo. El pago final simulado utiliza el saldo restante y la aprobación finaliza la obra. El historial de abonos es independiente del historial de pagos finales.
- En la solicitud, el cliente puede presentar opcionalmente tipo y número de identificación. El servidor no guarda el número completo: utiliza un HMAC SHA-256 con la variable `CLIENT_ID_PEPPER`, además de los últimos cuatro caracteres. **Configurar una clave aleatoria persistente de al menos 12 caracteres en el backend**, preferiblemente de 32 o más, sin publicarla en el frontend. Mantenerla fija para conservar la vinculación entre registros.
- El estado inicial de identificación es **pendiente de revisión**. El SUPERADMIN puede confirmar que efectuó una revisión externa del documento; solo entonces el historial administrativo agrupa solicitudes por el mismo resumen criptográfico. La comprobación real del documento y de la identidad **no está automatizada**; la confirmación es una declaración administrativa, no una validación oficial. No se suben fotografías de documentos.
- Las solicitudes sin identidad revisada se mantienen separadas en el historial, aunque tengan el mismo nombre. No se crea una cuenta de cliente obligatoria.
- La consola administrativa permite exportar el historial de abonos CSV, consultar los abonos por obra y confirmar la revisión externa. No se cambia el esquema de PostgreSQL: los nuevos campos se guardan en el documento de la solicitud existente.

## PWA: revisión para instalación móvil

- El proyecto usa `vite-plugin-pwa`, manifiesto web, iconos 192/512 y maskable, capturas y un botón de instalación. Se corrigió el enlace/QR de instalación para usar siempre `https://multioficios.tech/`, evitando direcciones de previsualización ajenas al dominio.
- Se actualizó la descripción del manifiesto para indicar pagos simulados al finalizar, y se simplificó `display_override` para dispositivos móviles.
- Android: abrir con Chrome por HTTPS y pulsar **Instalar App** o el menú de Chrome → **Instalar aplicación**. iPhone: abrir en Safari → **Compartir** → **Añadir a pantalla de inicio**. Los navegadores internos de WhatsApp/Instagram pueden bloquear la instalación; abrir el enlace en el navegador principal.
- Verificar en el servidor publicado que `/manifest.webmanifest`, los iconos, el service worker y el certificado HTTPS respondan correctamente. No se ha realizado una prueba real de instalación en dispositivos ni auditoría Lighthouse en esta entrega.

## Pruebas de aceptación pendientes

1. Realizar respaldo de PostgreSQL antes de actualizar. No ejecutar `docker compose down -v`.
2. Publicar solicitud, aceptar propuesta y registrar abono aprobado, rechazado y pendiente. Verificar que solo el aprobado reduce el saldo y que no se puede abonar más del precio.
3. Confirmar entrega, pagar el saldo ficticio y verificar el cierre y comprobante.
4. Presentar identificación desde el cliente, comprobar que no se marque automáticamente verificada, y revisar desde SUPERADMIN con una comprobación externa real.
5. Probar acceso sin token y comprobar que los listados públicos no exponen identificadores completos, HMAC, tokens ni historial de abonos.
6. Instalar la PWA en Android e iOS; revisar iconos, inicio standalone, actualización y acceso con conectividad intermitente.


## Actualización 23/11/2026: despliegue Hostinger y paquete de pruebas local

Este paquete integra en el código fuente las correcciones verificadas durante el despliegue de la Fase 5. La validación de acceso al administrador y la de perfiles de muestra fueron comprobadas por el usuario en su VPS; **este ZIP no es una exportación directa de la VPS** sino una reconstrucción desde el ZIP fuente aportado, más los cambios documentados. No incluye el `.env` real ni el volumen de PostgreSQL.

### Cambios incorporados

- `docker-compose.prod.yml`: transmite `ENABLE_DEMO_LOGIN` al backend (valor predeterminado `false`) y `CLIENT_ID_PEPPER` para la identificación opcional de clientes. La habilitación temporal de demostración requiere `ENABLE_DEMO_LOGIN=true` en `.env` y recrear solo `backend`.
- `docker-compose.yml`: permite controlar la demostración con `ENABLE_DEMO_LOGIN` (valor predeterminado `true` para desarrollo local), incluye `CLIENT_ID_PEPPER` de ejemplo **solo local**, y utiliza una contraseña administrativa de ejemplo distinta de las credenciales de la VPS.
- `src/data/serviceArea.ts`: incluye `SERVICE_AREA_MIDPOINT` utilizado por `InteractiveMap.tsx`. En este ZIP la cobertura autorizada se expresa por los límites rectangulares `south=4.480000`, `north=4.950000`, `west=-74.300000`, `east=-74.000000`, y no por el radio aproximado que aparecía en un archivo de la VPS. **Revisar esta diferencia antes de desplegar el ZIP de nuevo en Hostinger.**
- `.env.example`: documenta el interruptor de demostración y la precaución con el símbolo `$` en contraseñas. No contiene credenciales reales.
- Los seis teléfonos de prueba siguen definidos en `server.ts` para Carlos Eduardo Mendoza, Javier Orlando Herrera, Wilson Darío Garzón, Héctor Fabio Ramírez, José Ignacio Beltrán y Mauricio Silva Osorio. Son accesos ficticios, no una autenticación apta para usuarios reales.

### Inicio rápido en Windows con Docker Desktop

1. Extraer el ZIP en una carpeta de trabajo y abrir PowerShell allí.
2. Verificar que Docker Desktop esté abierto y en modo contenedores Linux.
3. Ejecutar `docker compose up -d --build` (sin `-f` utiliza `docker-compose.yml`).
4. Abrir `http://localhost:8081`; API: `http://localhost:5001`; PostgreSQL local: `127.0.0.1:5433`.
5. En el entorno local **sin `.env`**, la contraseña administrativa de prueba es `CambiarAdminLocal2026`; establecer `ADMIN_MASTER_PASSWORD` en un `.env` local si se desea otra. **No usar la contraseña de prueba en Internet.**
6. Verificar `docker compose ps` y `docker compose logs --tail=100 backend`. Los seis perfiles ficticios están habilitados localmente de forma predeterminada; `ENABLE_DEMO_LOGIN=false` los desactiva.
7. Para detener sin perder los datos: `docker compose down` (sin `-v`). La base de datos local permanece en el volumen `pgdata`.

Si se crea un `.env` a partir de `.env.example`, **sustituir todos los valores de ejemplo** antes de desplegar. En particular, `.env.example` trae `ENABLE_DEMO_LOGIN=false`: cambiarlo a `true` si se quieren probar perfiles ficticios en Docker local. `CLIENT_ID_PEPPER` debe ser persistente cuando se pruebe la identificación de clientes.

### Actualización de la VPS de Hostinger

El proyecto de la VPS está en `/opt/multioficios` y usa `docker-compose.prod.yml`. Antes de copiar nuevas versiones, respaldar PostgreSQL y código, y **conservar `.env` y los volúmenes**. Copiar código con `rsync` excluyendo `.env`, `backups/`, `node_modules/` y `data/`. Validar `docker compose -f docker-compose.prod.yml config --quiet` antes de ejecutar `docker compose -f docker-compose.prod.yml up -d --build`. Comprobar los cuatro servicios y probar administrador, técnicos, mapas y PWA. No usar `docker compose down -v`.

Para habilitar temporalmente perfiles ficticios en la VPS: establecer `ENABLE_DEMO_LOGIN=true` en `.env` y ejecutar `docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate backend`; desactivarlo cuando concluyan las pruebas. El uso público de credenciales ficticias es inseguro para usuarios reales.

**Contraseñas con `$`:** Docker Compose puede interpretar `$NOMBRE` como referencia a otra variable. En archivos `.env` puede utilizarse un valor entre comillas simples, por ejemplo `ADMIN_MASTER_PASSWORD='Ejemplo$Valor'`; en campos Compose, `$$` representa un dólar literal. No mostrar ni compartir el `.env` real.

### Comprobaciones y límites de este paquete

La corrección del error `MISSING_EXPORT SERVICE_AREA_MIDPOINT` y la validación de técnicos y administrador fueron reportadas como exitosas en Hostinger después de ajustar la configuración; el ZIP fuente recibido ya contiene el export de `SERVICE_AREA_MIDPOINT` y aquí se conserva. **No se ha probado este ZIP específico con los datos reales de la VPS ni se han incluido esos datos.** Los pagos y abonos son simulaciones.


### Corrección del mapa (23-11-2026)

El archivo `src/data/serviceArea.ts` incluye `SERVICE_AREA.bounds` con límites sur 4.480000, norte 4.950000, oeste -74.300000 y este -74.000000. `InteractiveMap.tsx` utiliza esos límites para inicializar Leaflet y evitar el panel en blanco por ausencia de `bounds`. Se mantiene la validación rectangular de cobertura ya presente en esta versión local.

Para aplicar el cambio en Docker local, reconstruir el frontend con `docker compose up -d --build` desde la carpeta del proyecto (o usar el archivo Compose correspondiente a la instalación).
