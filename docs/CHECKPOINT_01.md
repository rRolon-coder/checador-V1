# Punto de control funcional 01 — backend fases 0 a 4

Fecha de ejecución: 2026-12-10. Alcance: comprobación funcional acotada previa a
WhatsApp, sin auditoría exhaustiva, datos reales, frontend ni cambios de alcance.

## Resultado

**READY_WITH_PENDING: se puede comenzar la fase 5.** No se detectaron problemas
bloqueantes. Los pendientes documentados al final no impiden integrar WhatsApp.

## Estado por fase

| Fase | Estado comprobado | Evidencia |
|---|---|---|
| 0 | Correcta | Node 24.24.0, npm 11.21.3, workspaces, TypeScript estricto, PostgreSQL 18 saludable, migraciones desde cero, build y arranque HTTP. |
| 1 | Correcta | Bootstrap administrativo, login, cambio de contraseña, sesión PostgreSQL, CSRF, roles y restricciones administrativas. Suite: 12 pruebas. |
| 2 | Correcta | JCS, SHA-256, Ed25519, claves, cadena, checkpoints, concurrencia, jobs, permisos y append-only. Suite: 10 pruebas. |
| 3 backend | Correcta | Trabajadores, teléfono, estado, horarios, zonas, settings, vigencias e historia firmada. Suite: 9 pruebas. |
| 4 backend | Correcta | Jornada, cuatro movimientos, geocerca, clasificación, idempotencia, cierre, atomicidad y autorización por recurso. Suite: 7 pruebas. |

PostgreSQL se ejecutó mediante `checador-postgres-1` en estado `healthy`. Se usaron
bases nuevas terminadas en `_test`; no se modificaron ni eliminaron bases existentes.
Las migraciones `0000` a `0005` se aplicaron correctamente desde una base vacía.

El backend se inició dos veces con una clave Ed25519 temporal almacenada fuera del
repositorio. En ambos arranques `/api/health/ready` respondió `ok` con base y firma
disponibles; liveness respondió `ok` y OpenAPI publicó versión 3.1. La información
del escenario siguió presente después del reinicio. El par temporal se eliminó al
terminar.

Los ejemplos de entorno contienen todas las variables que exige `parseEnvironment`.
No existen `.env` ni clave privada locales en el checkout, lo cual es esperado: deben
crearse fuera de Git antes de un arranque de desarrollo o producción.

## Escenario integral ejecutado

En una instalación ficticia se realizó lo siguiente:

1. inicialización criptográfica y bootstrap de ADMIN;
2. login y cambio de contraseña temporal mediante API;
3. creación de trabajador ACTIVE mediante API;
4. vinculación y resolución del teléfono E.164;
5. creación y asignación de horario semanal;
6. creación y asignación de dos geocercas;
7. inicialización de settings laborales y operativos;
8. `CHECK_IN` interno válido a las 09:05, clasificado `ON_TIME`;
9. `TEMPORARY_EXIT` con motivo;
10. `TEMPORARY_RETURN`;
11. `CHECK_OUT` a las 17:55, clasificado `ON_TIME`;
12. consulta HTTP e interna de la jornada completada y sus cuatro movimientos.

Las fechas se fijaron al día local siguiente en `America/Mexico_City`, de modo que
horario, asignación y settings ya eran aplicables. `findByPhone` devolvió el
trabajador correcto y una nueva instancia de `AttendanceService` recuperó los cuatro
movimientos persistidos.

## Escenarios críticos

| Escenario | Resultado |
|---|---|
| Entrada duplicada | Rechazada con `ATTENDANCE_DAY_ALREADY_EXISTS`. |
| Coordenadas fuera de zonas autorizadas | Rechazadas por la suite de fase 4. |
| Movimiento en otra zona autorizada distinta de la entrada | Rechazado con `ATTENDANCE_ZONE_MISMATCH`. |
| Salida definitiva desde `ON_PERMISSION` | Aceptada sin fabricar regreso. |
| Nueva jornada de trabajador suspendido | Rechazada con `EMPLOYEE_NOT_ACTIVE`. |
| Cierre automático | Jornada `INCOMPLETE`, estado `OUTSIDE`, evento `SESSION_AUTO_CLOSED` y ningún movimiento ficticio. |
| Mutación desde AUDITOR | Rechazada por autorización backend. |
| Consulta EMPLOYEE de otro trabajador | Rechazada; la consulta propia fue aceptada. |
| Fallo de firma | Jornada y movimiento revertidos; cabecera sin avance parcial. |
| Idempotencia | La misma clave externa devolvió el mismo movimiento. |
| Reinicio | Readiness correcto tras reiniciar y datos todavía consultables. |

## Integridad interna

El flujo transversal generó 15 eventos, con secuencias consecutivas `1..15`. Se
comprobó para cada evento:

- `previousHash` igual al hash anterior, usando 64 ceros en genesis;
- hash SHA-256 correspondiente al payload canónico conservado;
- firma Ed25519 válida con la clave pública histórica indicada;
- referencias de movimientos a estado laboral, asignación y versión de horario,
  settings, asignación de zona y versión de zona;
- correspondencia exacta entre 4 movimientos, 4 eventos de asistencia y 4
  `attendance_event_refs`.

El rol efectivo fue `checador_runtime`, sin propiedad ni superusuario. Sus intentos
de modificar movimientos o evidencia histórica fueron rechazados. `TRUNCATE
integrity_events` también fue rechazado; PostgreSQL puede responder `0A000` por las
FK históricas antes de que el trigger produzca `55000`.

## Comprobaciones ejecutadas

- Typecheck de contratos y backend: correcto.
- ESLint con cero warnings: correcto.
- Build de contratos y backend: correcto.
- Unitarias de contratos: 11/11.
- Unitarias backend: 22/22.
- Integración completa: 38/38; la comprobación transversal temporal adicional: 1/1.
- Arranque, liveness, readiness y OpenAPI: correctos en dos inicios consecutivos.

## Problemas y correcciones

### BLOQUEANTE

Ninguno.

### NO BLOQUEANTE

- `README.md` todavía presenta el proyecto como fase 3 y afirma que no existen
  jornadas ni movimientos. Debe sincronizarse al iniciar la documentación de fase 5.
- El checkout no incluye `.env` ni clave privada, deliberadamente. El desarrollador
  debe completar el procedimiento documentado antes del arranque local.
- Las bases ficticias `checador_cp01_*_test` se conservaron porque este punto de
  control no autorizaba operaciones destructivas; pueden retirarse posteriormente
  con autorización explícita.

### MEJORA

- No existe todavía una fachada específica de orquestación para WhatsApp. Conviene
  crearla en fase 5 alrededor de los servicios actuales, sin mover reglas del motor
  de asistencia.

### Corrección puntual realizada

Se actualizó una expectativa de integración: después de añadir FK históricas en las
fases 3 y 4, PostgreSQL puede rechazar `TRUNCATE integrity_events` con `0A000` antes
del trigger append-only (`55000`). La prueba acepta ambos códigos; la protección no
se relajó.

## Preparación para WhatsApp

Los componentes necesarios para iniciar la fase 5 están disponibles:

- `EmployeeService.findByPhone` normaliza y resuelve E.164;
- `EmployeeService.getStatusAt` consulta estado laboral histórico;
- `AttendanceService.state` devuelve estado y movimientos disponibles;
- `AttendanceService.registerMovement` recibe fecha efectiva, recepción,
  coordenadas, motivo y `idempotencyKey` externo;
- el servicio devuelve movimientos tipados y errores estables en español;
- firma, persistencia y proyección se confirman en la misma transacción.

La fase 5 todavía debe aportar, como estaba previsto, verificación raw del webhook,
inbox/outbox, conversación persistente, deduplicación por message ID, control de
mensajes/botones obsoletos, tolerancia de recepción y adaptadores fake/Meta. Estas
son entregas propias de la fase 5, no dependencias ausentes del motor actual.
