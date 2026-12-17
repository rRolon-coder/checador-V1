> [Fase 11 · horarios, límite semanal y comida](COMIDAS.md) amplía los movimientos de fase 10.

> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Requerimientos — Checador

Estado: línea base aprobada; detalles técnicos propuestos se identifican como tales. Producto definitivo desde cero, instalación independiente para una empresa de 12 trabajadores, no SaaS. React, Express y PostgreSQL. Único canal ordinario de asistencia: WhatsApp con ubicación en zona autorizada. Sin QR, NFC, checado web, nómina, horas extras, calendario de excepciones ni auditoría ejecutada por el producto.

## RF-01 Usuarios y acceso
- Entidades cuenta y trabajador separadas. Roles fijos ADMIN, EMPLOYEE, AUDITOR; administrador puede ser trabajador; auditor exclusivo. Autorización en servidor y acceso propio por trabajador.
- Usuario y contraseña, alta y recuperación administrativa, sesiones persistentes en PostgreSQL, sin MFA. Contraseña temporal y cambio inicial propuestos. Activos y suspendidos consultan historial; inactivos no acceden como trabajadores. Revocar sesiones al perder permisos.
- Administrador gestiona usuarios, trabajadores, horarios, zonas, configuración, estadísticas y correcciones. Auditor consulta y extrae, sin modificaciones ni ejecución de auditorías. Trabajador consulta historial propio y checa por WhatsApp.

## RF-02 Trabajadores
Estados ACTIVE, SUSPENDED, INACTIVE; historial versionado. Suspensión con motivo, inicio y fin opcional; reactivación manual o automática al concluir periodo. Si cambia a estado no activo con jornada abierta, permitir terminarla (regreso y salida definitiva), no iniciar otra ni nueva salida temporal. No borrar historial. Vinculación administrativa directa de teléfono WhatsApp único vigente, conservar historial de cambios.

## RF-03 Horarios y configuración
Catálogo reutilizable semanal, días laborales/descanso, un intervalo por día sin cruce de medianoche; asignación individual con historial. Una jornada ordinaria por trabajador y fecha local. Cambios laborales (horarios, asignaciones, tolerancias, corte) efectivos al día siguiente; seguridad, estado y autorizaciones geográficas inmediatos. Versiones históricas inmutables, referenciadas por ID y hash, sin duplicar configuración completa en cada evento. Sin calendario de excepciones; justificación administrativa.

## RF-04 Asistencia
Estados operativos OUTSIDE, WORKING, ON_PERMISSION, independientes del estado laboral. CHECK_IN: OUTSIDE→WORKING; TEMPORARY_EXIT: WORKING→ON_PERMISSION; TEMPORARY_RETURN: ON_PERMISSION→WORKING; CHECK_OUT: WORKING u ON_PERMISSION→OUTSIDE. Salidas temporales sin límite de cantidad/duración, motivo libre obligatorio, sin autorización previa. Salida definitiva sin regreso permitido, sin inventar regreso. No reabrir jornada ordinaria terminada.
- Registro libre respecto a puntualidad, sujeto a estado, zona, jornada y corte. Entrada puntual o retardo; salida anticipada, puntual o posterior. Dos tolerancias globales versionadas: retardo de entrada y salida anticipada. Propuesta de frontera: entrada <= inicio+tolerancia es puntual; salida < fin-tolerancia anticipada, > fin posterior, resto puntual.
- Corte relativo a fin programado más gracia configurable, limitado al fin del día local. Evento firmado SESSION_AUTO_CLOSED, jornada INCOMPLETE, estado OUTSIDE; nunca fabricar salida. Recuperar tareas pendientes tras reinicio. No cruzar días.
- Duración total, intervalos de salida temporal y tiempo sin salidas son informativos, no horas remunerables. Si faltan extremos, mostrar desconocido; no usar corte como salida. Si salida definitiva desde permiso, conservar ausencia de regreso y distinguir intervalo hasta salida definitiva de regreso real.

## RF-05 Zonas
Círculos centro latitud/longitud y radio metros; asignación individual múltiple, versionada. Los cuatro movimientos requieren ubicación dentro de la misma zona elegida al entrar y actualmente autorizada. Propuesta: en solapamiento elegir menor distancia al centro, desempatar por ID; conservar ID lógico y versión usada en cada movimiento. Revocación inmediata puede impedir cierre ordinario; resolver administrativamente. Coordenadas WhatsApp no prueban presencia física ni precisión GPS.

## RF-06 WhatsApp
Meta Cloud API directa; identificar teléfono vinculado, menú dinámico según estado, flujo determinista persistente, motivo si corresponde, solicitar ubicación, validar y registrar, confirmar con folio solo tras commit. Caducidad de conversación y tolerancia de recepción configurables. Tiempo efectivo: timestamp del mensaje de ubicación; conservar recepción y persistencia. Deduplicar ID de mensaje; no reutilizar ubicación ni aceptar botones obsoletos. Propuesta: tolerancia de recepción limita antigüedad antes del corte; mensajes recibidos tras cierre se derivan a corrección, sin reabrir jornada. Fallo de confirmación no revierte registro.

## RF-07 Correcciones
Administrador directo, motivo obligatorio, sin límite temporal sobre historial conservado. Justificar, completar, corregir, invalidar movimientos y reconocer jornadas completas. Nuevos eventos firmados, nunca editar originales; distinguir hora original, efectiva reconocida y fecha real de intervención. Sin GPS ni origen WhatsApp ficticios. Correcciones de correcciones por nuevos eventos referenciados; validar secuencia efectiva, sin solapamientos ni cruces de día. Mostrar originales, efectivos y procedencia al trabajador y auditor. Sin doble aprobación ni solicitudes del trabajador. Adjuntos fuera del alcance inicial (propuesta).

## RF-08 Estadísticas y reportes
Dashboard operativo e histórico. Días esperados según horario y estado histórico; sin registro no equivale a falta injustificada. Descanso, suspensión, jornada completa/incompleta, ausencia justificada y procedencia administrativa diferenciados; jornada abierta no es incompleta hasta corte. Reportes Excel y PDF. Catálogo propuesto: asistencia, puntualidad, salidas temporales, incidencias, intervenciones. Filtros por fechas, trabajadores, horario, estado, zona cuando aplique. Historial propio web con detalle; descarga personal no incluida inicialmente (propuesta).

## RF-09 Evidencia
Cadena global SHA-256, firmas Ed25519, configuraciones versionadas referenciadas por hash, checkpoints diarios internos. Extracción exclusiva del auditor: ZIP con JSON estructurado, PDF/Excel legibles, manifiesto, claves públicas, checkpoints, especificación criptográfica y diccionario. Segmentos consecutivos o cadena completa; reportes pueden filtrar trabajador, advertir que segmento incluye terceros. Registrar extracción y hash del ZIP. No desarrollar verificador web, CLI ni dictamen de auditoría. Pruebas técnicas internas sí. Sin purgas automáticas; política legal pendiente. Formato provisional sujeto a normativa oficial.

## RNF
- VPS independiente, recursos propiedad de desarrolladora, Docker Compose, HTTPS, PostgreSQL privado, respaldos externos cifrados, rotación manual de clave privada protegida fuera de BD/repositorio/imagen. Logs estructurados, health checks, tareas fallidas.
- Transacciones atómicas, idempotencia, autorización por recurso, CSRF, cookies seguras, Argon2id, límites de intentos, secretos no registrados. No confirmar movimientos no persistidos.
- Disponibilidad razonable sin HA; contingencias por corrección administrativa. Sin Redis, colas externas ni microservicios inicialmente.
- Datos personales mínimos; no registrar cuerpos completos de mensajes innecesarios. Checkpoints internos no son anclaje independiente; firmas no prueban ubicación, hora certificada ni cumplimiento legal.

## Pendientes no bloqueantes y de salida a producción
Validar normativa laboral y privacidad, formatos oficiales, retención y aviso de privacidad; habilitación Meta y titularidad operativa; proveedor/retención de respaldos y objetivos de recuperación; valores iniciales de tolerancias, corte y conversación; zona horaria de empresa (propuesta America/Mexico_City, confirmar); tratamiento de entrada en descanso o sin horario (propuesta: rechazar sin horario laboral y permitir reconocimiento administrativo); acceso de administrador que también es trabajador inactivo (propuesta: deshabilitar acceso trabajador, conservar rol administrativo solo si autorizado expresamente). No convertir propuestas en decisiones aprobadas sin documentarlas.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.
