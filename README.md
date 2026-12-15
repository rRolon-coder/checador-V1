# Checador

Para producción consultar [instalación y despliegue](docs/DEPLOYMENT.md) y [operación y recuperación](docs/OPERATIONS.md). Usar compose.production.yaml con el entorno externo basado en infrastructure/production/.env.example. El Compose predeterminado sigue siendo de desarrollo.

La fase 8 agrega [extracción de evidencia para AUDITOR](docs/EVIDENCE.md).

Backend implementado hasta la fase 8 del sistema de control de asistencia. Incluye autenticación, cuentas, trabajadores, configuraciones versionadas, jornadas, movimientos, correcciones administrativas, estadísticas, reportes y una integración desacoplada con WhatsApp Cloud API. El núcleo de evidencia utiliza JCS, SHA-256, Ed25519, una cadena global y checkpoints persistentes. El proveedor fake permite desarrollo sin credenciales externas; la conexión real con Meta requiere configuración propia y no se activa por defecto.

## Requisitos

- Node.js 24 LTS y npm 11 o posteriores.
- Docker con Docker Compose.

Las versiones de dependencias quedan fijadas por `package-lock.json`. PostgreSQL sólo publica su puerto en `127.0.0.1` para desarrollo.

## Instalación desde cero

1. Copiar la configuración de ejemplo:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item apps/backend/.env.example apps/backend/.env
   ```

2. Sustituir `replace-with-a-local-password` por la misma contraseña local en ambos archivos y reemplazar `SESSION_SECRET` por al menos 32 caracteres aleatorios. Los archivos `.env` están excluidos de Git. Para desarrollo se mantiene `WHATSAPP_PROVIDER=fake`; los placeholders de Meta no se utilizan. No guardar credenciales reales en archivos versionados.
3. Instalar las dependencias:

   ```powershell
   npm ci
   ```

4. Iniciar PostgreSQL y esperar a que esté saludable:

   ```powershell
   docker compose up -d postgres
   docker compose ps
   ```

5. Aplicar explícitamente las migraciones:

   ```powershell
   npm run db:migrate
   ```

   La cuenta indicada en `DATABASE_URL` debe poder crear roles durante la primera
   migración. Ésta crea los grupos `checador_migrator` y `checador_runtime`; el
   backend cambia automáticamente al segundo mediante
   `DATABASE_RUNTIME_ROLE=checador_runtime` y opera con permisos mínimos.

6. Crear fuera del repositorio un directorio protegido para secretos y generar el par Ed25519. En desarrollo, `./secrets` se interpreta relativo a `apps/backend`; está ignorado por Git y Docker, pero para producción debe usarse una ruta montada externamente:

   ```powershell
   New-Item -ItemType Directory apps/backend/secrets
   npm run key:generate -- --private-key-path ./secrets/signing-private.pem --public-key-path ./secrets/signing-public.pem
   ```

   Configurar `SIGNING_PRIVATE_KEY_PATH=./secrets/signing-private.pem`. El comando utiliza creación exclusiva, no sobrescribe archivos y nunca imprime la clave privada.

7. Inicializar una sola vez la instalación y registrar la clave pública. La zona IANA debe confirmarse para cada instalación:

   ```powershell
   npm run integrity:init -- --timezone America/Mexico_City
   ```

   No se crea ningún evento ficticio. La instalación, la cabecera genesis y la activación de clave se confirman en una sola transacción.

8. Crear el primer administrador. El comando solicita la contraseña temporal sin mostrarla; no existen credenciales predeterminadas:

   ```powershell
   npm run bootstrap:admin -- --username admin --display-name "Administrador"
   ```

   Sólo funciona mientras no exista otro administrador habilitado. La cuenta deberá cambiar la contraseña temporal al iniciar sesión.

9. Iniciar backend y frontend:

   ```powershell
   npm run dev
   ```

Abrir <http://127.0.0.1:5173>. El backend escucha en <http://127.0.0.1:3000> y publica OpenAPI en <http://127.0.0.1:3000/api/openapi.json>.

## Autenticación y sesiones

- Sesiones opacas almacenadas en PostgreSQL; no se utilizan JWT.
- Cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- Expiración inicial configurable de ocho horas de inactividad (`SESSION_TTL_MS=28800000`), renovada durante el uso activo.
- CSRF sincronizado por sesión para login y toda operación mutante.
- El identificador de sesión se regenera después del login y del cambio de contraseña.
- Cambios de contraseña, restablecimientos, deshabilitación y cambios de roles revocan las sesiones aplicables.
- Cinco intentos fallidos en quince minutos bloquean inicialmente durante quince minutos; los tres valores son configurables.
- En producción, configurar `TRUST_PROXY_HOPS=1` cuando el backend esté detrás del Caddy previsto.

Roles disponibles: `ADMIN`, `EMPLOYEE` y `AUDITOR`. `ADMIN` puede coexistir con `EMPLOYEE`; `AUDITOR` es exclusivo. El backend aplica denegación por defecto y valida todos los permisos.

## Endpoints de fase 1

| Método y ruta | Uso |
|---|---|
| `GET /api/auth/csrf` | Inicializar sesión y obtener protección CSRF. |
| `POST /api/auth/login` | Iniciar sesión. |
| `POST /api/auth/logout` | Cerrar sesión. |
| `GET /api/auth/me` | Consultar usuario y roles actuales. |
| `POST /api/auth/change-password` | Cambiar contraseña temporal o voluntaria. |
| `GET /api/users` | Listar cuentas; sólo ADMIN. |
| `POST /api/users` | Crear cuenta temporal; sólo ADMIN. |
| `GET /api/users/:id` | Consultar cuenta; sólo ADMIN. |
| `PATCH /api/users/:id` | Modificar nombre, estado o roles; sólo ADMIN. |
| `POST /api/users/:id/reset-password` | Restablecer contraseña temporal; sólo ADMIN. |
| `POST /api/users/:id/revoke-sessions` | Revocar sesiones; sólo ADMIN. |

## Endpoints backend de fase 3

- `/api/employees`: trabajadores paginados, detalle, cuentas vinculadas, estados,
  teléfonos y snapshots históricos.
- `/api/schedules`: horarios semanales, versiones y trabajadores asignados.
- `/api/zones`: geocercas circulares y versiones.
- `/api/settings`: configuración vigente, histórica y programada.

Las operaciones de lectura requieren ADMIN o AUDITOR. Las mutaciones requieren
ADMIN y CSRF. EMPLOYEE no accede a catálogos administrativos. En una instalación
nueva, inicializar una vez los valores globales con
`POST /api/settings/initialize`: 10 minutos de tolerancia de entrada, 10 de salida
anticipada, 120 de gracia, 900 segundos de conversación y 300 de recepción
retrasada. El contrato completo y los ejemplos están en `/api/openapi.json`.

`JOB_SCHEDULER_ENABLED` controla las reactivaciones temporales y
`JOB_POLL_INTERVAL_MS` su frecuencia de consulta. Los jobs vencidos se recuperan
después de reiniciar.

## Motor de asistencia y WhatsApp

Los movimientos ordinarios (`CHECK_IN`, `TEMPORARY_EXIT`, `TEMPORARY_RETURN` y
`CHECK_OUT`) se registran únicamente mediante el servicio interno de asistencia;
no existe un endpoint web para crear checadas. Las consultas autenticadas están
documentadas en OpenAPI bajo `/api/attendance`.

La integración de fase 5 expone solamente el webhook técnico:

| Método y ruta | Uso |
|---|---|
| `GET /api/webhooks/whatsapp` | Challenge de suscripción de Meta mediante verify token. |
| `POST /api/webhooks/whatsapp` | Recepción firmada de mensajes y estados de entrega. |

El POST valida `X-Hub-Signature-256` sobre el cuerpo original, persiste primero en
el inbox y responde después. Los workers procesan inbox y outbox con leases,
reintentos e idempotencia por identificador externo. Una confirmación fallida no
revierte un movimiento ya confirmado con su evento firmado.

## Estadísticas y reportes de fase 7

ADMIN y AUDITOR disponen de `/api/analytics/calendar`, los dashboards
`/api/analytics/dashboard/{operational|statistics}` y cinco reportes bajo
`/api/analytics/reports/:type`. Los tipos son `ATTENDANCE`, `PUNCTUALITY`,
`TEMPORARY_EXITS`, `INCIDENTS` e `INTERVENTIONS`; se consultan como JSON paginado o
se exportan con `/export?format=xlsx|pdf`. Las rutas requieren sesión, `from` y `to`
cuando consultan un periodo, y admiten `view=EFFECTIVE|ORIGINAL`.

Los reportes son administrativos y no sustituyen la extracción formal de evidencia
de fase 8. Un día laborable sin registro se muestra sin convertirlo automáticamente
en ausencia injustificada, y las duraciones desconocidas permanecen nulas.

### Probar con el proveedor fake

1. Mantener `WHATSAPP_PROVIDER=fake`, definir valores locales para
   `WHATSAPP_APP_SECRET` y `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, y aplicar migraciones.
2. Preparar trabajador, teléfono, horario, zona y configuraciones vigentes.
3. Ejecutar la prueba integral aislada (la URL debe terminar en `_test`):

   ```powershell
   $env:TEST_PHASE5_DATABASE_URL='postgresql://<test-user>:<test-password>@127.0.0.1:5432/checador_phase5_test'
   npm run test:phase5
   ```

La suite construye webhooks Meta firmados localmente y comprueba conversación,
ubicación, deduplicación, caducidad, mensajes retrasados y recuperación. No se
publicó un endpoint de simulación y el proveedor fake no realiza llamadas de red.

### Conectar WhatsApp Cloud API

1. Configurar `WHATSAPP_PROVIDER=meta`, la versión vigente en
   `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET` y un
   `WHATSAPP_WEBHOOK_VERIFY_TOKEN` aleatorio.
2. Exponer por HTTPS `https://<host>/api/webhooks/whatsapp` y registrarla como URL
   de callback en Meta.
3. Suscribir las notificaciones de mensajes y confirmar que el challenge responde.
4. Reiniciar el backend. En producción, el arranque falla si falta una credencial
   requerida para el proveedor Meta.

La ventana de conversación se limita a respuestas iniciadas por el usuario. Esta
fase no implementa campañas, mensajes proactivos ni plantillas comerciales. La
integración real debe validarse en una cuenta de prueba de Meta antes de producción;
el repositorio prueba el adaptador Meta con HTTP simulado.

## Health checks

- `GET /api/health/live`: confirma que el proceso HTTP responde; no depende de PostgreSQL.
- `GET /api/health/ready`: comprueba PostgreSQL y que el archivo privado corresponda a una clave pública activa. No revela identificadores ni rutas; responde `503` si la firma no está disponible.

## Integridad criptográfica

- El protocolo detallado y sus vectores reproducibles están en `docs/ARCHITECTURE.md`.
- Los payloads se validan y serializan con RFC 8785 JCS en UTF-8. Se conserva exactamente el texto firmado.
- Se calcula SHA-256 sobre los bytes canónicos y Ed25519 firma los 32 bytes del digest, no su texto hexadecimal.
- Los hashes usan hexadecimal minúsculo y las firmas Base64 estándar.
- La cadena de eventos y la cadena de checkpoints son globales para la instalación y usan 64 ceros como hash genesis.
- `integrity_events`, `checkpoints`, claves, instalación y ciclo de vida son append-only. `chain_head` y `jobs` son estado operativo mutable.
- El scheduler crea por adelantado un job para la medianoche IANA siguiente, usa leases y recupera jobs pendientes o vencidos después de un reinicio.

Rotación manual durante una ventana de mantenimiento:

```powershell
npm run key:generate -- --private-key-path D:/secure/new-private.pem --public-key-path D:/secure/new-public.pem
npm run integrity:rotate-key -- --private-key-path D:/secure/new-private.pem --reason "Rotación programada"
```

Actualizar después `SIGNING_PRIVATE_KEY_PATH` y reiniciar el backend. La rotación bloquea `chain_head`; los eventos anteriores no se modifican ni se vuelven a firmar. Una clave retirada puede marcarse revocada con motivo:

```powershell
npm run integrity:revoke-key -- --key-id ed25519:<fingerprint> --reason "Motivo documentado"
```

Revocar la única clave activa hace fallar de forma segura toda escritura de evidencia hasta activar otra; la revocación no vuelve matemáticamente inválidas las firmas históricas.

### Usuarios PostgreSQL en producción

`DATABASE_URL` se reserva para migraciones y comandos de gestión de claves. `DATABASE_RUNTIME_URL` es la credencial LOGIN del proceso HTTP; no deben ser iguales en producción. Las migraciones crean los grupos `NOLOGIN` y ownership, pero el aprovisionamiento de contraseñas LOGIN se realiza fuera del repositorio, por ejemplo por un administrador PostgreSQL:

```sql
CREATE ROLE checador_migration_login LOGIN PASSWORD '<secret-from-vault>';
CREATE ROLE checador_runtime_login LOGIN PASSWORD '<different-secret-from-vault>';
GRANT checador_migrator TO checador_migration_login;
GRANT checador_runtime TO checador_runtime_login;
GRANT CONNECT ON DATABASE checador TO checador_migration_login, checador_runtime_login;
```

El aprovisionador que ejecuta por primera vez las migraciones necesita `CREATEROLE`. Después se revoca ese acceso extraordinario. El LOGIN runtime no es propietario, superusuario ni miembro de owner/migrator. En desarrollo Compose puede reutilizar `checador_app`, pero el pool ejecuta siempre como `checador_runtime`.

Ejemplo:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health/ready
```

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | Compila contratos e inicia backend y frontend con recarga. |
| `npm run build` | Genera los tres builds en orden. |
| `npm run typecheck` | Comprueba TypeScript estricto en todos los workspaces. |
| `npm run lint` | Ejecuta ESLint con cero advertencias permitidas. |
| `npm test` | Ejecuta las pruebas unitarias e HTTP iniciales. |
| `npm run test:integration` | Ejecuta autenticación contra PostgreSQL real indicado por `TEST_DATABASE_URL`. |
| `npm run test:integrity` | Ejecuta criptografía, concurrencia y permisos contra `TEST_INTEGRITY_DATABASE_URL`. |
| `npm run test:phase3` | Ejecuta trabajadores, versionado, concurrencia y permisos contra `TEST_PHASE3_DATABASE_URL`. |
| `npm run test:phase4` | Ejecuta el motor de asistencia contra `TEST_PHASE4_DATABASE_URL`. |
| `npm run test:phase5` | Ejecuta WhatsApp fake, webhook, inbox/outbox y conversación contra `TEST_PHASE5_DATABASE_URL`. |
| `npm run test:phase6` | Ejecuta correcciones e historial contra `TEST_PHASE6_DATABASE_URL`. |
| `npm run test:phase7` | Ejecuta calendario, estadísticas, reportes, exportaciones y permisos contra `TEST_PHASE7_DATABASE_URL`. |
| `npm run test:coverage` | Ejecuta pruebas de aplicaciones con cobertura. |
| `npm run db:generate` | Genera una migración revisable a partir del esquema Drizzle. |
| `npm run db:migrate` | Aplica migraciones pendientes a la URL configurada. |
| `npm run bootstrap:admin -- --username ... --display-name ...` | Crea de forma interactiva el primer administrador. |
| `npm run key:generate -- --private-key-path ... --public-key-path ...` | Genera un par Ed25519 sin sobrescribir archivos. |
| `npm run integrity:init -- --timezone ...` | Registra instalación y clave pública inicial. |
| `npm run integrity:rotate-key -- --private-key-path ... --reason ...` | Activa una clave nueva y retira la anterior atómicamente. |
| `npm run integrity:revoke-key -- --key-id ... --reason ...` | Registra una revocación con motivo. |

Para detener el entorno local:

```powershell
docker compose down
```

El volumen `postgres_data` conserva la base de datos. Eliminarlo con `docker compose down --volumes` destruye los datos locales y no forma parte del procedimiento habitual.

Si Windows no permite enlazar el puerto `5432`, asignar otro puerto libre en el `.env` raíz, por ejemplo `POSTGRES_PORT=55432`, y usar el mismo puerto en `DATABASE_URL` dentro de `apps/backend/.env`.

## Estructura

```text
apps/backend/       API Express, configuración, PostgreSQL y Drizzle
apps/frontend/      interfaz React/Vite
packages/contracts/ esquemas Zod y tipos compartidos
docs/               requisitos y decisiones del producto
compose.yaml        PostgreSQL de desarrollo
```

## Pruebas de integración

Las pruebas se niegan a ejecutar si la base no termina en `_test`. Ejemplo:

```powershell
docker exec checador-postgres-1 createdb -U checador_app checador_phase1_test
$env:TEST_DATABASE_URL='postgresql://checador_app:contraseña@127.0.0.1:5432/checador_phase1_test'
npm run test:integration
```

La suite cubre sesiones persistentes, expiración y revocación, CSRF, rate limit, cambio obligatorio, permisos, auditor exclusivo, cuenta deshabilitada, restablecimiento y protección concurrente del último administrador.

La suite de integridad requiere una base separada terminada en `_test`. No limpia evidencia entre ejecuciones: continúa la cadena, rota a una clave nueva y utiliza fechas de checkpoint posteriores. Cubre genesis, concurrencia, rollbacks, reinicio, ownership, grants, append-only, checkpoints, jobs, rotación, revocación y rechazo de claves inválidas.

La suite de fase 3 usa otra base aislada y tampoco elimina historia. Ejemplo:

```powershell
$env:TEST_PHASE3_DATABASE_URL='postgresql://checador_app:<password>@127.0.0.1:55432/checador_phase3_test'
npm run test:phase3
```

Cubre trabajadores, cuentas vinculadas, teléfonos concurrentes, horarios, zonas,
settings iniciales, reactivaciones, permisos append-only y acceso HTTP por rol/CSRF.

## Prueba manual

1. Ejecutar PostgreSQL, migraciones, bootstrap y `npm run dev`.
2. Abrir <http://127.0.0.1:5173> e iniciar sesión con la credencial temporal elegida.
3. Confirmar que sólo se permite cambiar la contraseña antes de acceder al layout.
4. En **Cuentas**, crear perfiles ADMIN, EMPLOYEE o AUDITOR, modificar estado/roles, restablecer contraseña y revocar sesiones.
5. Iniciar sesión en otra ventana con cada perfil y confirmar que sólo ADMIN accede a **Cuentas**.

## Decisiones de fases 0, 1 y 2

- La API y el frontend usan el mismo prefijo `/api`; Vite lo redirige al backend durante desarrollo.
- Readiness incluye PostgreSQL, mientras liveness no depende de servicios externos.
- Las migraciones se generan con Drizzle, se revisan y se aplican explícitamente. El registro de actividad es append-only mediante triggers PostgreSQL.
- PostgreSQL separa el rol propietario/migrador del rol `NOLOGIN` usado por la aplicación. El rol runtime sólo puede mutar el estado operativo necesario y no puede borrar cuentas ni modificar evidencia de actividad.
- La protección del último administrador usa una transacción y un lock advisory global; la exclusividad de AUDITOR usa un lock advisory por usuario y trigger de base de datos.
- Las contraseñas se almacenan con Argon2id y parámetros explícitos; nunca se devuelven hashes en la API.
- Las credenciales de los ejemplos son marcadores y deben reemplazarse sólo en archivos `.env` locales.
- `checador_owner`, `checador_migrator` y `checador_runtime` son roles `NOLOGIN`. En producción se asignan a cuentas LOGIN distintas; el backend sólo ejecuta `SET ROLE checador_runtime`.
- La clave privada nunca se almacena en PostgreSQL. En contenedores se monta desde el host o gestor de secretos como volumen de sólo lectura, por ejemplo `D:/secure/signing-private.pem:/run/secrets/signing-private.pem:ro`.
- Estas defensas no impiden que un superusuario de PostgreSQL o un administrador comprometido del servidor altere datos, binarios o claves.
