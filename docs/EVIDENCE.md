# Evidencia de fase 8

Aplicar `npm run db:migrate` (0008). Sólo AUDITOR con sesión vigente.
OpenAPI 0.8.0 publica los contratos en /api/openapi.json.
GET /api/evidence/events y /checkpoints bajo el mismo prefijo aceptan
sequenceFrom y sequenceTo decimales inclusivos en su propia secuencia.
GET /api/evidence/public-keys y GET /api/evidence/exports muestran claves
con ciclo de vida y resultados técnicos respectivamente. Todos admiten page
y pageSize (1, 20 por defecto, máximo 100).

Para jornadas, historial original y efectivo usar /api/attendance/days y
/api/attendance/history/{employeeId}/{workDate}. Para incidencias e intervenciones
usar /api/analytics/reports/INCIDENTS o INTERVENTIONS con from y to.
Las versiones y asignaciones siguen disponibles en las rutas de fase 3.

POST /api/evidence/exports requiere x-csrf-token y JSON. Enviar {} para todo.
Ejemplo de segmento con reporte independiente

```json
{"sequenceFrom":"1","sequenceTo":"3","report":{"from":"2026-12-01","to":"2026-12-15","view":"EFFECTIVE"}}
```

Descargar la respuesta application/zip como blob. Mostrar antes de descargar
que incluye terceros, teléfonos y ubicaciones. El tramo global nunca filtra por
trabajador. report permite hasta 367 días locales, employeeId, scheduleId,
laborStatus, zoneId, dayStatus y vista ORIGINAL o EFFECTIVE. Sin report se
incluye todo el calendario disponible hasta hoy incluso para segmentos.
Los filtros de clasificación y acción no aplican a asistencia general.
El calendario excluye días futuros. Las correcciones usan la fecha laboral,
incluso si se registraron después. ORIGINAL conserva el registro previo.

Una transacción REPEATABLE READ READ ONLY alimenta eventos, versiones, claves,
checkpoints y reportes. events.json es el tramo. dependencies.json contiene
eventos adicionales de configuración global y jornadas relacionadas. configurations.json
incluye todas las versiones con outsideSegment. corrections.json enumera intervenciones
del tramo o del periodo y trabajador solicitados antes de otros filtros de reporte.
Los PDF técnicos explican los campos, fronteras y límites de confianza.

manifest.json se firma en dominio EVIDENCE_MANIFEST_V1 sobre SHA-256 de JCS
UTF-8 sin signature, Ed25519 sobre los 32 bytes, salida Base64. files usa hashes
SHA-256 hex de los archivos sin comprimir salvo manifest.json. El hash del ZIP
final queda en audit_exports. GENERATED indica generación, no recepción del archivo.
FAILED registra fallos de generación tras validar acceso y solicitud.
No se persiste el ZIP. La descarga síncrona en memoria está pensada para la escala
inicial. Evaluar memoria con volúmenes históricos grandes antes de producción.

Para pruebas crear una base vacía nueva terminada en _test, configurar
TEST_PHASE8_DATABASE_URL y ejecutar desde la raíz
`npm exec -w @checador/backend -- vitest run integration/phase8.integration.test.ts`.

## Riesgo de dependencias antes del despliegue

npm audit --omit=dev informó 8 paquetes afectados en el árbol de producción.

| Severidad | Paquetes | Aplicabilidad y tratamiento |
|---|---|---|
| Alta | exceljs directo, unzipper transitivo | GHSA-2756-j7rr-9464 afecta extracción de archivos en disco. El servidor genera hojas en memoria y no extrae archivos de usuarios. Evaluar ExcelJS con unzipper posterior a 0.12.4 o reemplazar la dependencia si no hay versión compatible. |
| Moderada | glob, archiver-utils, archiver, zip-stream y rimraf transitivos | GHSA-c6wh-w8c3-cv3g afecta exclusiones absolutas en rutas con llaves. No se seleccionan archivos por glob en esta exportación. Evaluar actualización conjunta compatible con glob posterior a 14.0.5. |
| Moderada | uuid transitivo | GHSA-w5hq-g745-h8pq afecta v3/v5/v6 con buffer proporcionado. El backend usa randomUUID de Node. Evaluar consumidores compatibles con uuid >=11.1.1. |

Los avisos propagados no representan ocho defectos independientes. npm propone
bajar ExcelJS a 1.7.0 con ruptura de compatibilidad. No se aplicaron fixes.
Antes del despliegue revisar versiones disponibles y repetir las pruebas de generación
y lectura en entorno aislado. JSZip 3.10.2 ya estaba en el lockfile y se declara
directamente para construir el ZIP.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.

## Formato 2

Se conserva EVIDENCE_MANIFEST_V1 y el protocolo de eventos. Los archivos
reportes/meals.json y reportes/overtime.json contienen filas con view ORIGINAL
y EFFECTIVE para el periodo administrativo. Sus hashes se incluyen en files.
Se incluyen dependencias OVERTIME_AUTO_CLOSED. Tarifas, importes y nonces
privados quedan fuera del paquete. El resumen de asistencia conserva sus tres formatos.
