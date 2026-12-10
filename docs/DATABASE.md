# Modelo de datos — diseño inicial

PostgreSQL, migraciones Drizzle SQL revisadas. UUID para identidades, bigint para secuencias, timestamptz para instantes, date para día laboral, time para horario local. Nombres snake_case. Este diseño es propuesta implementable, no DDL definitivo. FK restrict en historial; no cascadas destructivas. Índices en FK y filtros frecuentes.

## Entidades
| Tabla | Campos esenciales y restricciones |
|---|---|
| users | id, username normalizado UNIQUE, display_name, password_hash, enabled, must_change_password, created_at, updated_at |
| user_roles | user_id, role; PK compuesta; auditor exclusivo mediante servicio transaccional y restricción/trigger |
| sessions | sid PK, sess json, expire; índice expire; formato connect-pg-simple |
| auth_rate_limits | scope ACCOUNT/IP, key_hash, attempts, window_started_at, blocked_until; PK(scope,key_hash); estado operativo mutable |
| employees | id, user_id UNIQUE FK, employee_number UNIQUE, full_name |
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
| signing_keys | key_id, public_key, fingerprint UNIQUE, valid_from, created_at; sin clave privada |
| signing_key_lifecycle_events | id, key_id, action ACTIVATE/RETIRE/REVOKE, recorded_at, reason, actor_ref; historial append-only |
| chain_head | installation_id PK, last_sequence, last_hash |
| integrity_events | sequence PK, event_id UNIQUE, event_type, employee_id nullable, recorded_at, effective_at nullable, actor_user_id nullable, key_id FK, previous_hash, event_hash UNIQUE, signature, canonical_payload text; append-only |
| checkpoints | sequence PK, local_date UNIQUE, generated_at, last_event_sequence, last_event_hash, previous_checkpoint_hash, checkpoint_hash, key_id, signature, canonical_payload; append-only |
| attendance_days | id, employee_id, work_date, schedule_version_id, settings_version_id, schedule_assignment_id, zone_id nullable, cutoff_at, status OPEN/COMPLETED/INCOMPLETE, operational_state, revision; UNIQUE(employee_id,work_date); proyección |
| attendance_event_refs | event_id PK FK, attendance_day_id FK, movement_type nullable, source, original_event_id nullable FK, whatsapp_message_id nullable UNIQUE; append-only índice por jornada |
| attendance_effective_movements | id, attendance_day_id, movement_type, effective_at, original_event_id nullable, latest_event_id, validity, classification; proyección reconstruible |
| attendance_day_annotations | day_id, latest_event_id, justification, disposition; proyección de justificaciones, admite día sin movimientos |
| whatsapp_conversations | phone PK, employee_id, state, pending_movement, request_nonce, request_message_id, reason, expires_at, version |
| whatsapp_inbox | message_id PK, received_at, message_at, normalized_payload, state, attempts, next_attempt_at, lease_until, error_code |
| whatsapp_outbox | id, dedup_key UNIQUE, recipient, payload, state, attempts, next_attempt_at, lease_until, provider_message_id |
| jobs | id, kind, logical_key UNIQUE, run_at, state, attempts, lease_until, last_error |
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

## Migraciones y recuperación
Crear esquema base, roles y grants; bootstrap instalación y clave pública; migraciones aditivas preferidas. Nunca reserializar payload firmado histórico. Backups externos cifrados de BD y respaldo separado de claves; probar restore y reconstrucción de proyecciones. Documentar pérdida de eventos tras restore, no ocultarla. Política de conservación legal pendiente; sin purgas automáticas de evidencia.

## Implementación de fase 1

La migración `0000_exotic_randall_flagg.sql` implementa `users`, `user_roles`, `sessions`, `activity_logs` y `auth_rate_limits`. También crea los grupos `NOLOGIN` `checador_migrator` y `checador_runtime`; la conexión del backend asume el segundo y sólo recibe privilegios sobre las operaciones necesarias. La exclusividad concurrente de AUDITOR se refuerza mediante trigger y lock advisory por usuario. `activity_logs` rechaza UPDATE, DELETE y TRUNCATE mediante triggers, y el rol runtime carece además de esos privilegios. La aplicación serializa cambios administrativos con un lock advisory global y comprueba dentro de la transacción que permanezca al menos un ADMIN habilitado. `auth_rate_limits` y `sessions` son estado operativo mutable; no forman parte de la evidencia histórica.
