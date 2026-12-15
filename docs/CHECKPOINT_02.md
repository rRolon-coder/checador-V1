# CHECKPOINT 02 — Validación transversal del backend

Fecha de ejecución: 2026-12-15  
Resultado: **READY_WITH_PENDING**

## Alcance y aislamiento

Se validó el backend implementado en las fases 0 a 6 sin modificar el frontend,
sin usar credenciales de Meta y sin alterar la instalación empleada en la prueba
real de WhatsApp. Las comprobaciones utilizaron PostgreSQL real en bases nuevas
terminadas en `_test`, el proveedor `FakeWhatsAppProvider` y un par Ed25519
temporal generado fuera del repositorio.

No se eliminaron bases de datos, no se regeneró la clave de la instalación real y
no se ejecutaron llamadas a WhatsApp Cloud API.

## Estado general

| Área | Resultado | Evidencia |
| --- | --- | --- |
| Fases 0 y 1 | Correcto | Migraciones limpias, autenticación, sesiones, CSRF, roles y permisos cubiertos por integración. |
| Fase 2 | Correcto | Cadena, firmas, claves, checkpoints, concurrencia y permisos append-only cubiertos con PostgreSQL real. |
| Fase 3 | Correcto | Trabajadores, teléfonos, estados, versiones, horarios, zonas y configuración cubiertos por integración. |
| Fase 4 | Correcto | Jornadas, transiciones, geocercas, clasificación, idempotencia, atomicidad y autocierre cubiertos. |
| Fase 5 | Correcto con fake | Webhook, inbox/outbox, conversación y flujo completo cubiertos con el proveedor fake. La conexión real con Meta ya había sido comprobada manualmente fuera de este checkpoint. |
| Fase 6 | Correcto | Las cuatro intervenciones, proyección efectiva, inmutabilidad, atomicidad y permisos fueron comprobados. |

El backend compilado arrancó en `127.0.0.1:3102` con la base y la clave
temporales. Los siguientes recursos respondieron correctamente:

- `GET /api/health/live`: `200`, estado `ok`.
- `GET /api/health/ready`: `200`, estado `ok`; confirmó PostgreSQL y la
  correspondencia entre la clave privada temporal y la clave pública activa.
- `GET /api/openapi.json`: `200`, documento OpenAPI `3.1.0`.

## Migraciones comprobadas

Se aplicaron desde cero las migraciones `0000` a `0007` sobre
`cp02_migrations_20261215_test`. Drizzle informó
`Migraciones aplicadas correctamente` y `drizzle.__drizzle_migrations` registró
ocho migraciones.

La inicialización de integridad en esa instalación aislada registró una clave
Ed25519 temporal y readiness confirmó que podía utilizarse para firmar. Los
archivos de clave se crearon en el directorio temporal del sistema, fuera del
repositorio.

## Comprobaciones estáticas y pruebas

Se ejecutó una sola pasada de cada conjunto existente para contratos y backend:

| Comprobación | Resultado real |
| --- | --- |
| Build de contratos | Correcto |
| Typecheck de contratos | Correcto |
| Typecheck de backend e integración | Correcto |
| ESLint de `apps/backend` y `packages/contracts` | Correcto, sin advertencias |
| Pruebas unitarias de contratos | 5 archivos, 13 pruebas aprobadas |
| Pruebas unitarias de backend | 7 archivos, 30 pruebas aprobadas |
| Build de backend | Correcto |
| Integración con PostgreSQL real | 6 archivos, 46 pruebas aprobadas |

Desglose de integración: autenticación 12, integridad 10, fase 3 nueve,
fase 4 siete, fase 5 cuatro y fase 6 cuatro. El error
`FAKE_WHATSAPP_SEND_FAILED` mostrado durante la ejecución fue provocado de forma
deliberada por la prueba de recuperación del outbox; la suite terminó aprobada.

Comandos principales ejecutados:

```text
npm run db:migrate -w @checador/backend
npm run build -w @checador/contracts
npm run typecheck -w @checador/contracts
npm run typecheck -w @checador/backend
npm exec eslint -- apps/backend packages/contracts --max-warnings=0
npm run test -w @checador/contracts
npm run test -w @checador/backend
npm run build -w @checador/backend
npm run test:integration -w @checador/backend
npm run key:generate -w @checador/backend -- <rutas temporales>
npm run integrity:init -w @checador/backend -- --timezone America/Mexico_City
npm run start -w @checador/backend
```

Las URL de PostgreSQL y los secretos temporales se suministraron sólo mediante
variables de entorno y no se registran en este documento.

## Flujo transversal de asistencia

Las suites de autenticación, fase 3 y fase 5 comprobaron conjuntamente la
autenticación administrativa, el alta del trabajador y su configuración, y el
flujo de conversación persistente. La prueba de fase 5 ejecutó con PostgreSQL y
proveedor fake:

1. identificación por teléfono normalizado;
2. apertura del menú y selección de entrada;
3. entrada con ubicación;
4. salida temporal con motivo;
5. regreso;
6. una segunda salida temporal;
7. salida definitiva desde `ON_PERMISSION`;
8. consulta de la jornada completada.

La base aislada de fase 5 terminó con dos jornadas, seis movimientos y seis
relaciones válidas entre movimiento y evento firmado. Los cinco movimientos de
la jornada transversal fueron `CHECK_IN`, `TEMPORARY_EXIT`,
`TEMPORARY_RETURN`, `TEMPORARY_EXIT` y `CHECK_OUT`. Todos conservaron referencias
históricas de estado laboral, asignación de zona y versión de zona; una consulta
de consistencia obtuvo 6 de 6 coincidencias.

También se comprobaron:

- rechazo de ubicación fuera de la geocerca;
- rechazo de transiciones y entradas duplicadas;
- deduplicación del webhook e idempotencia por identificador externo;
- conversación expirada y mensaje retrasado;
- recuperación de inbox y outbox mediante nuevas instancias de los workers;
- conservación de la checada cuando falla su confirmación y reintento posterior
  sin duplicar el movimiento;
- autocierre `INCOMPLETE` con un único movimiento original, sin fabricar una
  salida;
- rollback completo cuando falla la firma;
- consulta restringida del trabajador a su propia jornada.

## Correcciones administrativas

La suite de fase 6 partió de una jornada ordinaria original y comprobó:

- `JUSTIFY` sobre un día ausente;
- `COMPLETE` sobre una jornada completa no registrada, con entrada y salida de
  origen administrativo y sin ubicación ni evidencia ficticia;
- `CORRECT` sobre la hora reconocida de un movimiento original;
- `INVALIDATE` sobre un movimiento, excluyéndolo de la proyección efectiva;
- un segundo `COMPLETE` para restablecer una salida omitida en la proyección.

El resultado persistido fue: cinco intervenciones (una `JUSTIFY`, dos
`COMPLETE`, una `CORRECT` y una `INVALIDATE`), cinco eventos de intervención y
tres proyecciones efectivas. Los dos movimientos ordinarios originales
permanecieron sin cambios.

Se verificó la distinción entre historial original y efectivo, el incremento de
revisión, los motivos, el actor administrador, las fechas reconocidas y las
referencias afectadas. Una secuencia incoherente fue rechazada sin crear evento;
una indisponibilidad simulada de firma no dejó intervención ni proyección
parcial.

El auditor pudo consultar pero recibió `403` al intentar intervenir. El empleado
pudo consultar su propio historial y recibió `403` al intentar consultar el de
otro trabajador. La regla implementada mantiene la consulta para un trabajador
suspendido y la deniega cuando su estado vigente es `INACTIVE`; esta distinción
se revisó en el middleware compartido con las consultas de asistencia.

## Integridad y protección

En la base aislada de integridad se generaron 15 eventos. La comprobación SQL de
la cadena obtuvo cero enlaces rotos. Las pruebas verificaron además:

- genesis y secuencias consecutivas bajo concurrencia;
- hash del payload canónico y firmas Ed25519 válidas;
- rechazo de alteraciones y claves no registradas;
- rollback del evento y de la operación de negocio;
- continuidad tras recrear el servicio;
- rotación y revocación sin alterar firmas históricas;
- 13 checkpoints generados, encadenados, idempotentes y recuperables;
- rechazo de `UPDATE`, `DELETE` y `TRUNCATE` sobre eventos y checkpoints;
- rechazo de mutaciones de movimientos, intervenciones y versiones históricas
  mediante el rol ordinario de ejecución.

Estas comprobaciones son internas y no incorporan un verificador de auditoría ni
una herramienta para usuarios finales.

## Preparación para las fases 7 y 8

La información actual permite construir, sin cambiar el modelo existente:

- jornadas `COMPLETED` e `INCOMPLETE`;
- días laborables sin registro, cruzando fechas con las asignaciones y versiones
  históricas de horario;
- clasificaciones `ON_TIME`, `LATE`, `EARLY` y `AFTER_SCHEDULE`;
- salidas temporales y duración calculable cuando existe regreso o salida final;
- ausencias e incidencias justificadas;
- intervenciones administrativas con actor, motivo, revisión y evento;
- vista original y proyección efectiva;
- referencias a versiones, hashes, eventos, claves y checkpoints.

No se identificó una carencia estructural que impida implementar estadísticas,
reportes o la futura extracción de evidencia.

## Hallazgos, correcciones y pendientes

### BLOQUEANTE

Ninguno.

### NO BLOQUEANTE

- Los días laborables sin registro no están materializados como filas; la fase 7
  deberá derivarlos por rango utilizando las vigencias de horario y estado. Los
  datos necesarios existen y no requiere migración previa.
- La integración real con Meta no forma parte de la automatización y seguirá
  requiriendo una prueba controlada con credenciales externas. El proveedor fake
  permite aprobar el backend sin esa dependencia.
- Existe cobertura automatizada del empleado activo y de las reglas laborales de
  suspensión/inactivación, pero no una prueba HTTP dedicada que recorra ambos
  estados sobre el endpoint de historial de fase 6. La regla compartida fue
  revisada y no representa un bloqueo.

### MEJORA

- Incorporar en una fase posterior una prueba de aceptación compacta que reúna en
  un único archivo la creación por API, la conversación fake y una intervención.
  Las suites actuales ya cubren cada límite y su persistencia, por lo que no se
  duplicó esa cobertura durante este checkpoint.

No fue necesario corregir código productivo. Este checkpoint sólo añade el
presente informe.

## Conclusión

**READY_WITH_PENDING**: el backend está preparado para iniciar la fase 7. Los
pendientes son de cobertura y operación externa; no comprometen la consistencia,
la seguridad ni la integridad de los datos necesarios para las fases 7 y 8.
