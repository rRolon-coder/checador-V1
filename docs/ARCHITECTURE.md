> [Fase 11 · horarios, límite semanal y comida](COMIDAS.md) amplía los movimientos de fase 10.

> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Arquitectura técnica

El exportador XLSX escribe en memoria mediante ExcelJS. Cualquier incorporación de importaciones, imágenes o rutas externas requiere revisar [el análisis de dependencias](DEPENDENCY_SECURITY.md).

Propuesta de implementación pragmática basada en REQUIREMENTS.md. Monorepo npm workspaces: apps/backend, apps/frontend, packages/contracts, docs, infrastructure/caddy. Node 24 LTS, TypeScript strict, Express 5, React/Vite, PostgreSQL 18, Drizzle/pg, Zod, OpenAPI, React Router, TanStack Query, React Hook Form, Tailwind/shadcn, express-session/connect-pg-simple, Argon2id, Pino, ExcelJS, PDFKit, Vitest/Supertest. Confirmar compatibilidad al instalar, fijar lockfile. No añadir servicios innecesarios.

## Organización y límites

Backend y frontend evolucionan en paralelo dentro del mismo monorepositorio. Backend
es propietario de `apps/backend`, migraciones, infraestructura, reglas de negocio y
contratos públicos. Frontend es propietario de `apps/frontend`, experiencia de
usuario y consumo de API. `packages/contracts` es compartido y mantenido
principalmente por backend; `docs` requiere coordinación. Ningún equipo modifica el
área del otro sin autorización explícita. Las instrucciones específicas se ubican en
los `AGENTS.md` de cada árbol.

La integración ocurre en `develop`; `main` representa producción y `staging` lo
aprobado próximo a desplegar. El trabajo se realiza en `feature/backend-*` o
`feature/frontend-*`; `hotfix/*` nace desde producción. No existen ramas permanentes
por equipo. Cuando ambos dependan de un contrato, éste se integra primero para
desbloquear implementación y fixtures.

## Estrategia Contract First

Antes de implementar un módulo público, backend presenta para coordinación:

1. rutas y métodos HTTP;
2. parámetros de path/query, filtros y paginación;
3. schemas Zod de request y response con ejemplos válidos;
4. códigos HTTP y códigos estables de error;
5. roles, autorización por recurso y efectos de sesión/CSRF;
6. actualización OpenAPI y fixtures tipados.

Los schemas de `@checador/contracts` son la fuente principal de verdad y los tipos se
derivan con `z.infer`. OpenAPI reutiliza sus JSON Schemas; la metadata HTTP sigue
siendo explícita en backend. Modelos Drizzle, filas SQL, hashes y campos internos no
se exportan. Se prefieren evoluciones aditivas. Un cambio incompatible exige acuerdo,
plan de migración y actualización coordinada de servidor, OpenAPI, fixtures y
consumidores.

Los contratos pueden integrarse antes que el handler para que frontend desarrolle
contra datos simulados validados con Zod. El fixture debe indicar que es simulado y no
inventar campos fuera del schema acordado. No se incorpora Orval ni otro generador
durante esta transición; puede evaluarse cuando la API sea estable.

## Convenciones de API

- Base relativa: `/api`. Producción usa mismo origen. En desarrollo Vite sirve en
  `127.0.0.1:5173` y proxifica `/api` a `127.0.0.1:3000`.
- Especificación: `GET /api/openapi.json`, OpenAPI 3.1. No hay Swagger UI integrada.
- No hay CORS habilitado: el modo soportado es mismo origen/proxy. Un origen separado
  requerirá una decisión backend explícita, allowlist y pruebas de cookies/CSRF.
- Autenticación: cookie de sesión opaca `HttpOnly`, `SameSite=Lax` y `Secure` en
  producción. El cliente usa `credentials: 'same-origin'`; no hay JWT.
- CSRF: obtener `GET /api/auth/csrf` y enviar `x-csrf-token` en login, logout, cambio
  de contraseña y toda mutación autenticada. El token rota al regenerar sesión.
- Errores: `{code,message,details?,requestId}`. `code` es estable para lógica cliente;
  `message` está en español; `details` nunca contiene secretos.
- Fechas instantáneas públicas: ISO 8601 UTC con milisegundos. Fechas laborales:
  `YYYY-MM-DD` interpretadas en la zona IANA de instalación.
- Identificadores públicos: UUID en minúsculas. Secuencias `bigint` que lleguen a JSON
  se representan como cadenas decimales.
- Roles: `ADMIN`, `AUDITOR`, `EMPLOYEE`; `AUDITOR` es exclusivo. La UI puede ocultar
  opciones, pero el backend siempre vuelve a autorizar.
- Paginación: el listado actual de usuarios no pagina y devuelve `{users:[...]}`. Los
  nuevos listados paginados usarán, salvo justificación documentada, `page` (desde 1)
  y `pageSize` (predeterminado 20, máximo 100), con respuesta
  `{items,page,pageSize,total}`; el schema concreto debe acordarse antes del endpoint.

## Despliegue
Caddy sirve build React y proxy /api al backend; webhook HTTPS público /api/webhooks/whatsapp. Mismo origen para web/API. PostgreSQL solo red interna; secretos montados, usuario no root cuando viable. Compose dev con hot reload y prod con imágenes reproducibles; migraciones explícitas antes de arrancar. Health liveness y readiness (BD y disponibilidad de firma, sin revelar secretos). VPS 2 vCPU/2–4 GB como estimación, no benchmark.

## Backend
src/modules/{auth,users,employees,schedules,geofences,settings,integrity,attendance,whatsapp,corrections,reports,exports,activity,jobs}; src/db, src/config, src/shared. Cada módulo rutas/controlador, servicio de negocio y repositorio cuando aporte valor; no capas vacías. Contratos Zod compartidos sin dependencias de servidor. Errores estables {code,message,details?,requestId}; validación de entrada y autorización en servidor. OpenAPI incremental. Frontend por features, rutas protegidas, consultas TanStack; no confiar en permisos UI.

## Seguridad
Sesión opaca persistida PG, cookie HttpOnly/Secure/SameSite=Lax en prod, regenerar al login, CSRF en mutaciones web, expiración propuesta 8 h, revocar al cambiar credenciales/permisos. Rate limit login por cuenta/IP, Argon2id, contraseña temporal de un uso, sin secretos en logs. Auditor exclusivo; ADMIN+EMPLOYEE permitido. Cuenta inicial mediante comando de bootstrap, no contraseña por defecto. Roles DB separados migrador, aplicación y respaldo; aplicación no puede UPDATE/DELETE/TRUNCATE tablas de evidencia ni cambiar permisos. Host/DB superusuario siguen siendo amenazas.

### Implementación de fase 1

La expiración inicial aplicada es de ocho horas de inactividad y se configura con `SESSION_TTL_MS`. El token CSRF sincronizado se conserva en la sesión y se rota al regenerar la sesión después del login o cambio de contraseña. El rate limit persistente usa hashes SHA-256 de la clave de cuenta normalizada y de la IP, sin guardar esos valores en claro. Los contratos Zod compartidos generan también los esquemas publicados en `/api/openapi.json`. El bootstrap recibe la contraseña de forma interactiva o por stdin y se niega a crear otro administrador cuando ya existe uno habilitado. La conexión de aplicación asume `checador_runtime`, un rol `NOLOGIN` de permisos mínimos creado por la migración y configurable mediante `DATABASE_RUNTIME_ROLE`; el propietario o migrador no se usa durante la atención HTTP normal.

## Integridad — protocolo v1 implementado en fase 2

### Codificación y valores permitidos

El texto se serializa con RFC 8785 JCS mediante `canonicalize` 5.1.0 y se convierte directamente a bytes UTF-8. No se aplica normalización Unicode: los puntos de código se conservan exactamente y se rechazan sustitutos UTF-16 no emparejados. Los objetos deben ser JSON simples, sin `undefined`, `BigInt`, funciones, prototipos especiales ni claves duplicadas. El protocolo admite `null`, booleanos, cadenas y enteros seguros IEEE-754; rechaza `NaN`, infinitos, `-0`, floats y enteros fuera del rango seguro. Esta restricción adicional evita cantidades ambiguas en datos de negocio.

Secuencias y cantidades de precisión de dominio se representan como cadenas. Una secuencia usa `0|[1-9][0-9]*`. Fechas instantáneas usan UTC ISO 8601 exactamente `YYYY-MM-DDTHH:mm:ss.SSSZ`; fechas locales usan `YYYY-MM-DD`. UUID se escriben en minúsculas. Coordenadas, radios y distancias futuras usarán decimal sin exponente, sin `+`, sin ceros iniciales y sin ceros fraccionarios finales: `0`, `-19.5`, `123.45`; `-0` se normaliza a `0`. El formato criptográfico tiene versión textual `"1"`.

### Payload de evento

El objeto validado contiene exactamente:

```json
{
  "payloadType": "INTEGRITY_EVENT_V1",
  "schemaVersion": "1",
  "installationId": "uuid",
  "sequence": "decimal positivo",
  "eventId": "uuid",
  "eventType": "MAYUSCULAS_CON_GUION_BAJO",
  "employeeId": "uuid o null",
  "recordedAt": "UTC con milisegundos",
  "effectiveAt": "UTC con milisegundos o null",
  "actor": { "type": "SYSTEM|USER", "userId": "uuid o null" },
  "source": "SYSTEM|ADMIN|EMPLOYEE|WHATSAPP|JOB",
  "previousHash": "64 hex minúsculas",
  "keyId": "ed25519:<fingerprint>",
  "references": [{ "type": "TIPO", "id": "identificador", "hash": "64 hex o null" }],
  "data": {}
}
```

`SYSTEM` exige `actor.userId=null`; `USER` exige UUID. `eventHash` y `signature` no forman parte del payload. El primer evento usa 64 ceros como `previousHash`. No se crea un evento genesis ficticio: el primer evento de negocio real recibe secuencia `"1"`.

### Hash y firma

1. Validar el objeto completo.
2. Obtener el texto JCS y conservarlo literalmente en `canonical_payload`.
3. Calcular `digest = SHA-256(UTF8(canonical_payload))`.
4. Guardar `lowercaseHex(digest)` como hash.
5. Firmar los 32 bytes de `digest` con `crypto.sign(null, digest, privateEd25519Key)`.
6. Guardar la firma como Base64 estándar con padding.

Nunca se firman los 64 caracteres ASCII del hexadecimal. La clave pública se guarda como PEM SPKI. Su fingerprint es SHA-256 hexadecimal minúsculo de los bytes DER SPKI, y `keyId` es `ed25519:` seguido de ese fingerprint. La clave privada usa PEM PKCS#8, sólo existe en archivo externo protegido y debe montarse `:ro` en contenedores.

### Append y locks

Toda escritura bloquea primero la única fila de `chain_head` con `SELECT ... FOR UPDATE`. Bajo ese lock lee secuencia/hash, comprueba que la clave privada corresponde a una clave pública cuyo último evento de ciclo de vida es `ACTIVATE`, obtiene `clock_timestamp()` de PostgreSQL con precisión de milisegundos, construye, firma e inserta el evento y actualiza la cabecera. La secuencia es `last_sequence + 1`, por lo que un rollback no deja huecos. La API interna permite ejecutar una operación de negocio en el mismo `PoolClient`; cualquier fallo revierte evento, cabecera y negocio. El orden obligatorio futuro es cabecera, luego locks de proyección. No se hacen llamadas de red en la transacción.

Rotación y revocación también bloquean `chain_head`. La rotación inserta la nueva pública, registra `RETIRE` para la anterior y `ACTIVATE` para la nueva en una transacción. El historial tiene una secuencia monotónica propia para resolver empates de reloj. Nunca se actualizan claves ni firmas anteriores. `REVOKE` requiere motivo y expresa una decisión operativa, no invalida retroactivamente las matemáticas de una firma. Sin una clave activa que corresponda al archivo privado, las escrituras y readiness fallan de forma segura.

### Checkpoints y tareas

El payload separado por dominio contiene exactamente:

```json
{
  "payloadType": "CHECKPOINT_V1",
  "protocolVersion": "1",
  "installationId": "uuid",
  "checkpointSequence": "decimal positivo",
  "localDate": "YYYY-MM-DD",
  "generatedAt": "UTC con milisegundos",
  "lastEventSequence": "decimal no negativo",
  "lastEventHash": "64 hex minúsculas",
  "previousCheckpointHash": "64 hex minúsculas",
  "keyId": "ed25519:<fingerprint>"
}
```

Se aplica el mismo SHA-256/Ed25519. El primer checkpoint usa 64 ceros como hash anterior. `localDate` es única por instalación y la creación bloquea `chain_head`, por lo que snapshot, secuencia e idempotencia son consistentes aun con concurrencia. `generatedAt` siempre es la hora real; un job retrasado conserva su fecha objetivo pero no finge haber sido generado antes.

El scheduler calcula con Temporal la siguiente medianoche de la zona IANA persistida, incluidos cambios DST, y crea por adelantado un job único `daily-checkpoint:<fecha>`. Los jobs usan `FOR UPDATE SKIP LOCKED`, lease de cinco minutos y reintento; un proceso nuevo recupera jobs `PENDING` o `RUNNING` con lease vencido. Los checkpoints y jobs no exponen endpoints.

### Hashes de versiones históricas

El componente mínimo de versionado canonicaliza `{payloadType:"HISTORICAL_VERSION_V1", schemaVersion:"1", versionType, versionId, effectiveFrom, content}`. El SHA-256 del texto resultante es `content_hash`. La futura fila histórica conservará por separado `recorded_at` y vigencia; el evento firmado referenciará `versionId` y `contentHash`, sin duplicar toda la configuración.

### Vectores reproducibles

Se usa la semilla privada del vector 1 de RFC 8032 (`9d61...7f60`). Su clave pública es la del mismo vector y el identificador SPKI de este protocolo es `ed25519:06e3fd8fda29bb60ab59557de61edb0aecdb231134be30e75b455f8e1b792fa9`.

Evento ficticio canónico:

```text
{"actor":{"type":"SYSTEM","userId":null},"data":{"message":"prueba"},"effectiveAt":null,"employeeId":null,"eventId":"00000000-0000-4000-8000-000000000002","eventType":"TEST_EVENT","installationId":"00000000-0000-4000-8000-000000000001","keyId":"ed25519:06e3fd8fda29bb60ab59557de61edb0aecdb231134be30e75b455f8e1b792fa9","payloadType":"INTEGRITY_EVENT_V1","previousHash":"0000000000000000000000000000000000000000000000000000000000000000","recordedAt":"2030-01-01T00:00:00.000Z","references":[],"schemaVersion":"1","sequence":"1","source":"SYSTEM"}
```

SHA-256: `4c392c6f8432d0b132a959965e5786f4c80100b1c81b528b1a555c65ddfe6598`

Firma Base64: `bU1/nVJuAcXvaqdzKIZTXUsWeGlrVYubj8dOr1qJXWT8Q6CxxWaMYqyIcPYPk5yflM6dv4ANAA8yZHKc74quAg==`

Checkpoint ficticio canónico:

```text
{"checkpointSequence":"1","generatedAt":"2030-01-02T00:00:00.000Z","installationId":"00000000-0000-4000-8000-000000000001","keyId":"ed25519:06e3fd8fda29bb60ab59557de61edb0aecdb231134be30e75b455f8e1b792fa9","lastEventHash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","lastEventSequence":"1","localDate":"2030-01-01","payloadType":"CHECKPOINT_V1","previousCheckpointHash":"0000000000000000000000000000000000000000000000000000000000000000","protocolVersion":"1"}
```

SHA-256: `bc2aebc42a6006367b244f2d63c505210ba74b67766a5ad1d8ae31e7578b11b2`

Firma Base64: `Sd1rIek+ExZIP7GBbU1jtVT3BswP/CA5xvuqlUhY/OcIFFicZ3VBAtx4em1XrsF+mlh8NysyELnXW2bD6Za6CA==`

Las pruebas incluyen además el vector JCS de RFC 8785, SHA-256 de `abc` y la firma Ed25519 vacía de RFC 8032.

### Límites

JCS y firmas detectan cambios al verificarse, pero no impiden a un administrador privilegiado borrar o reemplazar base, aplicación y claves. Los checkpoints son internos, no timestamp certificado ni anclaje externo. Las firmas no prueban presencia física, exactitud GPS, hora legal ni cumplimiento normativo. La custodia, respaldo cifrado y referencia pública externa de claves siguen siendo controles operativos indispensables.

## Trabajadores y configuración histórica — fase 3 backend

Los módulos `employees`, `schedules`, `zones` y `settings` usan contratos Zod
compartidos y rutas autenticadas. ADMIN lee y modifica; AUDITOR sólo lee; EMPLOYEE
no accede a catálogos administrativos. Cada mutación protegida calcula primero el
hash `HISTORICAL_VERSION_V1`, agrega un evento a la cadena y escribe versión,
proyección y actividad dentro de la misma transacción.

Las configuraciones laborales iniciales pueden entrar en vigor en la fecha local
actual. Versiones y reasignaciones posteriores de horario, tolerancias y cierre se
programan para el día local siguiente. Teléfonos, estados, zonas y autorizaciones
geográficas son inmediatos. Las fechas locales se resuelven con la zona IANA de la
instalación; no dependen de `TZ` del host.

Teléfonos se interpretan inicialmente con país MX si no incluyen prefijo y se
normalizan con `libphonenumber-js` a E.164. Las coordenadas y radios llegan como
decimales canónicos, se almacenan como `numeric` y se normalizan de nuevo al salir.
Haversine usa radio terrestre medio IUGG `6371008.8 m`; una distancia calculada
`<= radio` pertenece a la zona, sin tolerancia adicional.

La configuración inicial se crea una vez mediante una mutación ADMIN firmada:
entrada tardía 10 min, salida anticipada 10 min, gracia de cierre 120 min,
conversación 900 s y recepción retrasada 300 s. Son decisiones iniciales de
implementación configurables, no conclusiones legales.

## Motor de asistencia — fase 4 backend

`AttendanceService` es el único punto interno de registro ordinario. No existe una
ruta HTTP web para checar. El servicio resuelve fecha y horario en la zona IANA de
la instalación, valida transición, estado laboral, geocerca y versión autorizada,
normaliza coordenadas y distancia, y agrega la evidencia mediante
`IntegrityEventService`. La cadena se bloquea primero; dentro de su callback se
bloquean trabajador y jornada, se revalidan las referencias y se persisten jornada,
movimiento y evidencia antes del mismo commit.

En geocercas superpuestas se elige primero la menor distancia calculada y, en empate,
el UUID de zona en orden ascendente. Los movimientos siguientes conservan la
identidad de zona de la entrada, aunque usan y firman la versión vigente aplicable.
Las entradas se clasifican `ON_TIME/LATE`; las salidas `EARLY/ON_TIME/AFTER_SCHEDULE`.
El job persistente de cierre usa como instante efectivo el menor entre fin+gracia y
la medianoche local siguiente, registra su ejecución real y nunca fabrica regreso o
salida.

## WhatsApp
La fase 5 implementa una interfaz de proveedor con adaptadores `fake` y Meta. La
versión de Graph API es configurable y el modo Meta exige al arrancar Phone Number
ID, access token, App Secret y verify token. El fake no realiza red ni requiere
credenciales externas. No existe endpoint público de simulación.

El GET del webhook compara el verify token; el POST calcula HMAC-SHA-256 sobre los
bytes originales y compara en tiempo constante antes de parsear. Un lote puede
contener varios mensajes y estados de entrega. Los estados actualizan únicamente
la proyección del outbox; nunca se interpretan como mensajes del trabajador. Cada
mensaje normalizado se inserta en inbox por su ID externo antes de responder 2xx.

Workers separados reclaman jobs con `FOR UPDATE SKIP LOCKED`, lease y reintento
exponencial. El worker de inbox serializa por teléfono mediante advisory lock. El
outbox se envía fuera de la transacción de asistencia: una falla de confirmación no
revierte el movimiento ya firmado y puede recuperarse por su `dedup_key`. La red de
Meta no permite afirmar entrega exactamente una vez; el movimiento sí es
idempotente mediante `whatsapp:<message_id>`.

La conversación persistente usa `IDLE`, `AWAITING_ACTION`, `AWAITING_REASON` y
`AWAITING_LOCATION`, nonce por menú y expiración configurada. Sólo una ubicación
asociada a una solicitud vigente invoca el motor de asistencia. El timestamp del
mensaje es el instante efectivo, `received_at` es la recepción local y el motor
mantiene su propio registro de persistencia. La tolerancia de recepción proviene de
la configuración versionada. Para identificación se canonicaliza la variante móvil
mexicana legado `+521...` que Meta puede emitir hacia el E.164 administrativo
`+52...`; después de identificar al trabajador, conversación y outbox usan ese
E.164 canónico para coincidir con el destinatario permitido por Meta. No se almacena
el payload raw después de normalizarlo.

## Correcciones administrativas — fase 6 backend

Las correcciones no actualizan `attendance_movements`, `attendance_event_refs` ni
eventos previos. Cada operación `JUSTIFY`, `COMPLETE`, `CORRECT` o `INVALIDATE`
agrega una fila append-only en `attendance_interventions` y un evento firmado
`ATTENDANCE_<OPERACION>`. Evento, intervención, actividad y proyección efectiva se
confirman en una sola transacción.

`attendance_effective_projections` es una proyección mutable por trabajador y fecha
laboral con revisión optimista. Las consultas detalladas separan `original`,
`effective` e `interventions`. Los movimientos administrativos tienen procedencia
explícita y `originalEvidence=null`: no se inventan coordenadas, recepción ni origen
WhatsApp. Una rectificación conserva separadas la evidencia original y los valores
reconocidos.

La proyección valida orden temporal estricto, pertenencia al mismo día local y las
transiciones OUTSIDE/WORKING/ON_PERMISSION. Una jornada reconocida completa termina
en `CHECK_OUT`; invalidar un extremo puede producir `INCOMPLETE`, nunca una secuencia
incompatible. Una ausencia justificada puede existir sin movimientos. Se rechazan
intervenciones sobre jornadas abiertas y revisiones concurrentes obsoletas.

## Estadísticas y reportes — fase 7 backend

`ReportService` resuelve en lectura un calendario por trabajador y fecha combinando
estado laboral, asignación de horario, versión semanal, jornada original y proyección
efectiva. Las vigencias se seleccionan para la fecha local consultada; un cambio
posterior no reinterpreta el pasado. Los días futuros se identifican, pero no entran
en métricas, y el día local actual sin registro permanece `CURRENT_IN_PROGRESS` en
vez de convertirse en incidencia.

Las vistas `EFFECTIVE` y `ORIGINAL` usan el mismo servicio. La primera aplica
`attendance_effective_projections`; la segunda conserva movimientos y estados
originales. Un día laborable sin registro se expone como categoría descriptiva, no
como ausencia injustificada y sin crear filas, movimientos o eventos. Los porcentajes
publican numerador y denominador; cuando éste es cero, el porcentaje es `null`.

Los cinco reportes (`ATTENDANCE`, `PUNCTUALITY`, `TEMPORARY_EXITS`, `INCIDENTS` e
`INTERVENTIONS`) producen primero filas tipadas comunes. JSON pagina esas filas y
ExcelJS/PDFKit generan `.xlsx` y `.pdf` desde el mismo resultado completo. Se
conservan duraciones desconocidas como `null`; duración total y duración sin salidas
temporales son informativas y no representan horas trabajadas ni nómina. Consultar o
exportar no escribe evidencia criptográfica. ADMIN y AUDITOR pueden leer; EMPLOYEE no
accede a estos agregados administrativos.

## Tiempo y tareas
Instantes timestamptz UTC; fecha laboral y horario en zona IANA de instalación. Usar biblioteca de tiempo con zona explícita; no depender TZ host. Reloj sincronizado NTP. Corte exclusivo al menor de fin+gracia y siguiente medianoche local. Jobs persistentes PG con lease, reintentos y unicidad lógica: cierres, reactivaciones, checkpoints, inbox/outbox. Recuperar al iniciar y escanear periódicamente. No generar salidas ficticias ni retrofechar ejecución. La tolerancia de recepción inicial es 300 segundos y la conversación expira inicialmente tras 900 segundos de inactividad; ambos valores son versionados y configurables.

## Exportación y operación
Snapshot consistente de lectura para exportar segmento por secuencia, incluir eventos intermedios y dependencias históricas, referencias de borde y checkpoints disponibles. Correcciones posteriores a periodo se incluyen mediante alcance explícito hasta fecha de extracción o se declaran excluidas; no presentar un segmento como historial completo. Manifiesto firmado con hashes de archivos (excluye su propia firma), alcance, versión y fecha; hash ZIP en actividad después de generar. Sin verificador ni dictamen. Proteger descarga y temporales, eliminar temporales tras uso. PDF/Excel derivados de la misma proyección. Logs JSON con requestId, sin tokens ni ubicaciones innecesarias. Backup externo cifrado diario propuesto, restauración probada y reconciliación de head/clave antes de reabrir escrituras. No restaurar silenciosamente sobre una cadena más reciente.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.
