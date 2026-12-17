> [Fase 11 · horarios, límite semanal y comida](COMIDAS.md) amplía los movimientos de fase 10.

> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Modelo de datos — diseño inicial

PostgreSQL, migraciones Drizzle SQL revisadas. UUID para identidades, bigint para secuencias, timestamptz para instantes, date para día laboral, time para horario local. Nombres snake_case. Este diseño es propuesta implementable, no DDL definitivo. FK restrict en historial; no cascadas destructivas. Índices en FK y filtros frecuentes.

## Entidades
| Tabla | Campos esenciales y restricciones |
|---|---|
| users | id, username normalizado UNIQUE, display_name, password_hash, enabled, must_change_password, created_at, updated_at |
| user_roles | user_id, role; PK compuesta; auditor exclusivo mediante servicio transaccional y restricción/trigger |
| sessions | sid PK, sess json, expire; índice expire; formato connect-pg-simple |
| auth_rate_limits | scope ACCOUNT/IP, key_hash, attempts, window_started_at, blocked_until; PK(scope,key_hash); estado operativo mutable |
| employees | id, user_id UNIQUE FK, employee_number UNIQUE, full_name, hire_date DATE nullable, social_security_number VARCHAR(11) UNIQUE nullable |

La migración 0009 conserva en NULL los dos datos desconocidos para trabajadores
existentes. La fecha contractual se guarda sin hora y es independiente de
created_at. No modifica el inicio del seguimiento de asistencia. El NSS se
guarda como texto de once dígitos con ceros iniciales. La unicidad sólo aplica
a valores informados. Los eventos de edición identifican los campos cambiados
sin incluir el valor del NSS. Restringir el acceso a la base y a sus copias.
| employee_status_versions | id, employee_id, status, reason, effective_from, suspension_end_date nullable, recorded_at, actor_id, content_hash; historial append-only |
| employee_phone_versions | id, employee_id, phone_e164, action BIND/UNBIND, effective_from, actor_id, content_hash |
| active_phone_bindings | employee_id UNIQUE, phone_e164 UNIQUE, version_id; proyección mutable |
| schedules | id, created_at; identidad estable |
| schedule_versions | id, schedule_id, version, name, enabled, effective_from_date, content_hash; UNIQUE(schedule_id,version) |
| schedule_version_days | version_id, weekday 1–7, is_workday, start_time, end_time; PK compuesta, fin>inicio en laborables, nulos en descanso |
| employee_schedule_assignments | id, employee_id, schedule_id, effective_from_date, recorded_at, actor_id, content_hash; historial append-only |
| zones | id, created_at |
| zone_versions | id, zone_id, version, name, latitude, longitude, radius_m, enabled, effective_from, content_hash; rangos lat/lon, radio positivo |
| employee_zone_assignment_events | id, employee_id, zone_id, action GRANT/REVOKE, effective_from, actor_id, content_hash |
| settings_versions | id, version, effective_from_date, entry_late_minutes, exit_early_minutes, cutoff_grace_minutes, content_hash; valores no negativos |
| whatsapp_settings_versions | id, version, effective_from, conversation_ttl_seconds, receive_tolerance_seconds, content_hash; valores válidos |
| installation | id, timezone, created_at; una fila; zona horaria estable inicialmente |
| signing_keys | key_id `ed25519:<fingerprint>` PK, public_key PEM SPKI, fingerprint SHA-256 DER UNIQUE, valid_from, created_at; sin clave privada |
| signing_key_lifecycle_events | id, sequence UNIQUE monotónica, key_id, action ACTIVATE/RETIRE/REVOKE, recorded_at, reason, actor_ref; historial append-only ordenado por sequence |
| chain_head | installation_id PK, last_sequence, last_hash |
| integrity_events | sequence bigint PK, event_id UNIQUE, installation_id FK, event_type, employee_id nullable sin FK hasta fase 3, recorded_at, effective_at nullable, actor_type, actor_user_id nullable, source, key_id FK, previous_hash, event_hash UNIQUE, signature Base64, canonical_payload text; append-only |
| checkpoints | sequence bigint PK, installation_id FK, local_date UNIQUE por instalación, generated_at, last_event_sequence bigint, last_event_hash, previous_checkpoint_hash, checkpoint_hash UNIQUE, key_id FK, signature, canonical_payload; append-only |
| attendance_days | id, employee_id, work_date, referencias y hashes de horario/asignación/settings, zone_id, horas programadas, cutoff_at, status OPEN/COMPLETED/INCOMPLETE, operational_state, revision y fechas de apertura/cierre; UNIQUE(employee_id,work_date); proyección mutable |
| attendance_movements | id, attendance_day_id, event_id UNIQUE, movement_type, effective_at, received_at, recorded_at, motivo, coordenadas, distancia, referencias y hashes de zona/asignación/estado laboral, clasificación, source e idempotency_key UNIQUE nullable; append-only |
| attendance_event_refs | event_id PK FK, attendance_day_id FK, movement_id UNIQUE nullable, event_kind MOVEMENT/AUTO_CLOSE y tiempos efectivo/registro; append-only índice por jornada |
| attendance_day_annotations | day_id, latest_event_id, justification, disposition; proyección de justificaciones, admite día sin movimientos |
| attendance_interventions | id, event_id UNIQUE, employee_id, attendance_day_id nullable, target_movement_id nullable, action JUSTIFY/COMPLETE/CORRECT/INVALIDATE, scope DAY/MOVEMENT, work_date, reason, operation_data, actor_user_id, recorded_at, revision UNIQUE por trabajador/fecha; append-only |
| attendance_effective_projections | PK(employee_id,work_date), original_day_id nullable UNIQUE, latest_intervention_id, revision, projection JSONB, updated_at; proyección mutable, no evidencia original |
| whatsapp_conversations | phone PK, employee_id, state, pending_movement, request_nonce, request_message_id, reason, expires_at, version |
| whatsapp_inbox | message_id PK, received_at, message_at, normalized_payload, state, attempts, next_attempt_at, lease_until, error_code |
| whatsapp_outbox | id, dedup_key UNIQUE, recipient, payload, state, attempts, next_attempt_at, lease_until, provider_message_id |
| jobs | id, kind, logical_key UNIQUE, payload, run_at, state PENDING/RUNNING/COMPLETED, attempts, lease_until, completed_at, last_error, created_at, updated_at; estado operativo |
| activity_logs | id, actor_id, action, target_ref, recorded_at, metadata minimizada; append-only para aplicación |
| audit_exports | id, auditor_id, created_at, filters, sequence_from/to, event_count, package_hash, status; sin dictamen de integridad |

## Relaciones y reglas
users 1—N roles; users 0—1 employees; employees 1—N estados, teléfonos, asignaciones, jornadas; schedules 1—N versiones 1—7 días; zones 1—N versiones y N—M empleados por eventos de asignación; jornada 1—N referencias de eventos; cadena global 1—N eventos y checkpoints. La proyección de jornada no es evidencia original. Para ausencia justificada sin movimientos se crea registro diario administrativo sin simular entrada/salida. El catálogo y sus asignaciones se resuelven según fecha efectiva; cambios múltiples para misma fecha se ordenan por secuencia firmada, no por reloj solamente.

## Integridad y concurrencia
- Tablas históricas y evidencia sin UPDATE/DELETE/TRUNCATE para rol runtime; proyecciones, sesiones, inbox/outbox y jobs sí mutables con permisos mínimos. Migrador separado. Restricciones SQL para unicidad y rangos; reglas de secuencia en servicio transaccional.
- IDs y hashes de versiones de horario, asignación, tolerancias, estado, teléfono, zona y autorización aplicables dentro del payload firmado. Incluir distancia y coordenadas normalizadas, resultado, timestamps de proveedor/recepción/persistencia, versión de algoritmo. No duplicar configuración completa. Para correcciones incluir motivo, actor, referencia y valores reconocidos; para cierre, deadline y ejecución real.
- Cambios de configuración y sus eventos firmados en misma transacción. Proyecciones actualizadas atómicamente con append. Evitar carreras entre cierre, suspensión, mensajes y correcciones mediante orden uniforme de locks. Una jornada por fecha; un mensaje de ubicación no produce dos movimientos.
- Proyección efectiva valida orden temporal, alternancia de movimientos, ausencia de solapamientos y fecha local. Una salida desde permiso no inventa regreso. Corrección de corrección referencia versión vigente; rechazar conflictos concurrentes. Reconocimiento histórico no altera estado operativo actual salvo intervención explícita válida sobre jornada abierta.
- Índices: attendance_days(employee_id,work_date), (work_date,status); integrity_events(employee_id,effective_at), (recorded_at), event_type; versiones por identidad/fecha; inbox/outbox/jobs por estado y next_attempt/run_at; sessions(expire). No particionamiento inicial.

## Implementación del motor de asistencia — fase 4

`attendance_days` conserva la proyección operativa y puede actualizarse únicamente
por el runtime; no admite borrado ni truncado. `attendance_movements` y
`attendance_event_refs` son evidencia histórica append-only protegida por permisos y
triggers. Cada movimiento referencia las versiones históricas usadas y se inserta
junto con el evento firmado y la actualización de jornada en una sola transacción.

La unicidad `(employee_id, work_date)` impide más de una jornada ordinaria diaria.
`idempotency_key` queda preparado para el futuro identificador de mensaje de
WhatsApp. El job `ATTENDANCE_AUTO_CLOSE` es único por jornada, usa lease y marca la
jornada `INCOMPLETE` en el corte sin insertar un movimiento ficticio. El cierre
conserva por separado su instante efectivo y el instante real firmado de ejecución.

## Implementación de WhatsApp — fase 5

La migración `0006_solid_pride.sql` añade `whatsapp_conversations`,
`whatsapp_inbox` y `whatsapp_outbox`, además de los tipos de estado y los kinds
`WHATSAPP_INBOX`/`WHATSAPP_OUTBOX` de jobs. Inbox usa el identificador externo como
clave primaria. Outbox usa `dedup_key` única y conserva por separado el ID y estado
reportados por el proveedor.

`whatsapp_conversations` referencia al trabajador y restringe combinaciones
incompatibles de estado, movimiento y motivo. Los teléfonos se validan en formato
E.164. Índices por vencimiento, remitente y próximo intento soportan recuperación y
procesamiento concurrente. Las tres tablas son estado operativo mutable: runtime
puede seleccionar, insertar y actualizar, pero no borrar ni truncar. El contenido
raw del webhook no se conserva; inbox guarda sólo el mensaje normalizado necesario
para procesarlo.

El registro de asistencia continúa siendo la evidencia append-only. Inbox, outbox y
conversación son infraestructura recuperable y no sustituyen al evento firmado. Un
mensaje repetido no crea otro inbox ni otro job, y la clave de idempotencia del
movimiento impide duplicar una checada aunque se repita el procesamiento.

## Implementación de correcciones — fase 6

La migración `0007_wise_tigra.sql` agrega las intervenciones append-only y la
proyección efectiva. El runtime sólo selecciona e inserta intervenciones; triggers
rechazan UPDATE, DELETE y TRUNCATE. La proyección permite SELECT, INSERT y UPDATE al
runtime, pero no DELETE ni TRUNCATE. Ambas tablas pertenecen a `checador_owner`.

La revisión `(employee_id, work_date, revision)` serializa intervenciones y detecta
clientes obsoletos. `operation_data` conserva valores reconocidos e identificadores
administrativos, nunca ubicación ficticia. El evento firmado referencia jornada o
movimiento cuando existe y la proyección puede representar una ausencia justificada
sin fila original en `attendance_days`.

## Consultas de fase 7

La fase 7 no agrega tablas ni migraciones. El calendario laboral se deriva por rango
de `employee_status_versions`, `employee_schedule_assignments`, `schedule_versions`
y `schedule_version_days`, y se combina con `attendance_days`, movimientos,
intervenciones y `attendance_effective_projections`. Los días sin registro no se
materializan y no generan evidencia. Para la escala inicial prevista se calculan los
agregados bajo demanda con un rango máximo de 367 días inclusivos; no se introduce un
almacén analítico ni precálculo persistente.

## Migraciones y recuperación
Crear esquema base, roles y grants; bootstrap instalación y clave pública; migraciones aditivas preferidas. Nunca reserializar payload firmado histórico. Backups externos cifrados de BD y respaldo separado de claves; probar restore y reconstrucción de proyecciones. Documentar pérdida de eventos tras restore, no ocultarla. Política de conservación legal pendiente; sin purgas automáticas de evidencia.

## Implementación de fase 1

La migración `0000_exotic_randall_flagg.sql` implementa `users`, `user_roles`, `sessions`, `activity_logs` y `auth_rate_limits`. También crea los grupos `NOLOGIN` `checador_migrator` y `checador_runtime`; la conexión del backend asume el segundo y sólo recibe privilegios sobre las operaciones necesarias. La exclusividad concurrente de AUDITOR se refuerza mediante trigger y lock advisory por usuario. `activity_logs` rechaza UPDATE, DELETE y TRUNCATE mediante triggers, y el rol runtime carece además de esos privilegios. La aplicación serializa cambios administrativos con un lock advisory global y comprueba dentro de la transacción que permanezca al menos un ADMIN habilitado. `auth_rate_limits` y `sessions` son estado operativo mutable; no forman parte de la evidencia histórica.

## Implementación de fase 2

Las migraciones `0001_jazzy_sentinel.sql` y `0002_right_phalanx.sql` añaden instalación, claves públicas, ciclo de vida, cabecera global, eventos, checkpoints y jobs. `installation.singleton=true` con índice único garantiza una instalación. `chain_head` comienza en secuencia 0 y hash de 64 ceros; inicializarla no inserta eventos. Todas las secuencias criptográficas son `bigint` y se transportan como texto para evitar pérdida de precisión JavaScript.

Restricciones SQL validan hashes hex de 64 caracteres, `key_id`, Base64 Ed25519 de 88 caracteres, secuencias positivas, actor consistente, identificadores únicos y una fecha de checkpoint por instalación. Las FK históricas usan `RESTRICT`. `employee_id` permanece UUID nullable sin FK únicamente porque `employees` corresponde a fase 3; la FK se añadirá cuando exista la tabla sin cambiar payloads anteriores.

Triggers rechazan UPDATE, DELETE y TRUNCATE sobre `installation`, `signing_keys`, `signing_key_lifecycle_events`, `integrity_events` y `checkpoints`, incluso para el propietario durante operación ordinaria. El runtime sólo recibe SELECT/INSERT en eventos y checkpoints, SELECT y UPDATE de las columnas `last_sequence,last_hash` de cabecera, y permisos mutables sobre jobs. No puede insertar claves ni eventos de ciclo de vida. Los comandos de claves usan una conexión administrativa/migradora, bloquean cabecera y sólo añaden filas.

Roles PostgreSQL:

- `checador_owner`: `NOLOGIN`, propietario de `public`, tablas, enums y funciones.
- `checador_migrator`: `NOLOGIN`, miembro de owner; una cuenta LOGIN separada lo asume sólo al migrar o administrar claves.
- `checador_runtime`: `NOLOGIN`, nunca propietario ni superusuario; el backend lo asume con `DATABASE_RUNTIME_ROLE`.

La primera migración necesita una cuenta de aprovisionamiento con `CREATEROLE` para crear estos grupos. En producción se crean cuentas LOGIN distintas y se concede únicamente el grupo correspondiente; no se reutiliza el LOGIN migrador en `DATABASE_URL` del proceso HTTP. Desarrollo usa el usuario propietario de Compose para aplicar migraciones, pero el proceso cambia inmediatamente a runtime. Las pruebas consultan `current_user`, `rolsuper` y `relowner` para comprobar esta separación.

La protección no cubre a un superusuario, al administrador del host ni a quien pueda sustituir migraciones, binarios o la clave privada. Los triggers son defensa adicional y no sustituyen backups, custodia externa de claves ni revisión de privilegios.

## Implementación backend de fase 3

Las migraciones `0003_handy_hannibal_king.sql` y
`0004_perpetual_azazel.sql` implementan trabajadores, estados, teléfonos,
horarios, asignaciones, zonas y settings. Las identidades estables (`employees`,
`schedules`, `zones`) permanecen separadas de sus versiones. Todas las versiones
conservan el contenido JSON, su serialización JCS exacta, `content_hash`, instante
de registro, vigencia, actor nullable para operaciones `SYSTEM` y el `event_id`
firmado que las originó.

Las tablas históricas y sus siete días de horario rechazan `UPDATE`, `DELETE` y
`TRUNCATE` mediante triggers. El runtime sólo puede insertar historia.
`active_phone_bindings` es una proyección mutable que aplica unicidad concurrente
tanto por trabajador como por E.164. Las restricciones únicas de identidad y
vigencia impiden dos estados o configuraciones ambiguas para el mismo instante o
fecha.

`EMPLOYEE_REACTIVATION` amplía los jobs persistentes. Su payload referencia la
versión de suspensión esperada; antes de reactivar se bloquea el trabajador y se
comprueba que esa versión continúe vigente. Un cambio administrativo posterior
convierte el job en obsoleto y se completa sin crear otra versión.

Los roles propietarios y migradores reciben los nuevos objetos; `checador_runtime`
puede actualizar `employees` y la proyección telefónica, pero no alterar catálogos
históricos. Estas restricciones no protegen frente a un superusuario o administrador
del host.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.

## 15B · Justificaciones

0017_justification_revocation añade REVOKE_JUSTIFICATION al enum de acciones.
La operación firmada y operation_data conservan incidents (tipo y movimiento
dentro de empleado y fecha) o justificationId para revocar. Las intervenciones
anteriores se preservan. NO_RECORD es una disposición JSON de la proyección
tras revocar una ausencia. No crea movimientos ni modifica la evidencia.
