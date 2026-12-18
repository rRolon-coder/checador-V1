> [Fase 11 · horarios, límite semanal y comida](COMIDAS.md) amplía los movimientos de fase 10.

> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Plan de implementación por equipos

Las fases funcionales y su numeración se conservan. Backend y frontend pueden cerrar
sus entregables de forma independiente: una fase backend no espera a que exista UI,
pero sus contratos deben estar acordados y disponibles para frontend. Las decisiones
funcionales provienen de `REQUIREMENTS.md`; este documento organiza el trabajo, no
amplía alcance.

## Estado actual

| Fase | Estado | Resultado |
|---|---|---|
| 0 | Implementada | Workspaces, TypeScript, Express, React/Vite, PostgreSQL, Drizzle, pruebas y entorno local. |
| 1 | Implementada | Autenticación, sesiones, roles, administración de cuentas, contratos y UI inicial. |
| 2 | Implementada | JCS/SHA-256/Ed25519, cadena global, claves, checkpoints, jobs y versionado mínimo. |
| 3 backend | Implementada | API de trabajadores, estados, teléfonos, horarios, zonas, settings, historia firmada y reactivaciones. Frontend pendiente. |
| 4 backend | Implementada | Motor de asistencia, geocercas, jornadas, movimientos y cierre automático. |
| 5 backend | Implementada | WhatsApp Cloud API, webhook, inbox/outbox y conversación persistente. |
| 6 backend | Implementada | Intervenciones append-only e historial original/efectivo. Frontend pendiente. |
| 7 backend | Implementada | Calendario histórico, dashboards, cinco reportes y exportación Excel/PDF. Frontend pendiente. |

## Flujo común Contract First

Para cada módulo desde fase 3:

1. Backend propone endpoints, permisos, parámetros, paginación, errores, ejemplos y
   schemas Zod.
2. Frontend revisa que el contrato cubra flujos, estados vacíos y errores sin pedir
   detalles internos.
3. Los contratos acordados, fixtures y OpenAPI se integran temprano en `develop`.
4. Backend implementa y prueba el servidor; frontend puede avanzar con fixtures
   validados y sustituirlos después por el cliente HTTP.
5. Cambios incompatibles regresan a coordinación; no se corrigen unilateralmente en
   un consumidor.

## Fases 3 a 9

### Fase 3 — trabajadores y configuración histórica

- **Backend:** trabajadores separados de cuentas; estados y teléfonos históricos;
  horarios/versiones/días; asignaciones; zonas/versiones; settings; hashes de
  contenido y eventos firmados en transacción.
- **Contratos públicos:** CRUD y consultas históricas, vigencias, filtros, errores de
  conflicto y permisos ADMIN; lecturas necesarias para selección en UI.
- **Frontend:** gestión administrativa de trabajadores, teléfonos, horarios, zonas y
  configuración; estados de carga/error/vacío y formularios accesibles.
- **Dependencia:** backend puede terminar con API y pruebas; frontend inicia con
  fixtures tras aprobar contratos. La integración UI espera endpoints estables.
- **Aceptación backend:** migraciones reproducibles, historia inmutable, vigencias y
  hashes correctos, concurrencia y autorización probadas con PG real.
- **Aceptación frontend:** flujos administrativos consumen contratos acordados,
  muestran vigencia/historial y pasan typecheck, pruebas y build.

### Fase 4 — motor de asistencia

**Estado backend: implementado.** Contratos y consultas públicas disponibles; el
registro queda como servicio interno para la integración de fase 5. La interfaz
frontend continúa como entregable independiente.

- **Backend:** estados OUTSIDE/WORKING/ON_PERMISSION, cuatro movimientos, jornada,
  proyecciones, geofence, corte y jobs; append firmado atómico sin movimientos
  ficticios.
- **Contratos públicos:** consultas de jornada/historial y resultados administrativos;
  no se crea un endpoint web de checado ordinario.
- **Frontend:** vistas de historial propio y supervisión administrativa permitida;
  estados incompletos y tiempos desconocidos explícitos.
- **Dependencia:** reglas y clasificación pertenecen al backend; frontend no las
  recalcula.
- **Aceptación backend:** transiciones, zona fija, salida desde permiso, corte,
  reinicio, idempotencia y concurrencia probados.
- **Aceptación frontend:** presenta proyección/origen sin inventar datos y restringe
  navegación según contratos, sin asumir que eso autoriza.

### Fase 5 — WhatsApp

Estado backend: implementada con proveedor fake comprobado y adaptador Meta probado
con transporte HTTP simulado. La conexión contra una cuenta real de Meta queda como
validación operativa previa a producción.

- **Backend:** adaptador fake y Meta, firma del webhook, inbox/outbox, conversación,
  deduplicación, reintentos y confirmación sólo después del commit.
- **Contratos públicos:** sólo configuración/estado administrativo que realmente se
  exponga; el webhook Meta no se consume desde React.
- **Frontend:** configuración y diagnóstico administrativo definidos por contrato; no
  implementa mensajería ni checado web.
- **Dependencia:** frontend trabaja con fake/fixtures; llamadas Meta reales dependen de
  autorización externa.
- **Aceptación backend:** firma raw, duplicados, botones obsoletos, expiración,
  ubicación y timestamps probados sin secretos en logs.
- **Aceptación frontend:** distingue estado operativo y errores sin mostrar payloads o
  secretos del proveedor.

### Fase 6 — correcciones e historial

**Estado backend: implementado.** Los contratos y OpenAPI están disponibles; las
interfaces frontend siguen siendo un entregable independiente.

- **Backend:** eventos correctivos append-only, justificaciones, reconocimiento,
  invalidación y corrección de corrección con proyección válida.
- **Contratos públicos:** historia original/efectiva, procedencia, conflictos y
  operaciones ADMIN; lectura propia EMPLOYEE y lectura AUDITOR.
- **Frontend:** editor administrativo, comparación original/efectiva e historial
  propio de sólo lectura.
- **Dependencia:** backend define validez y conflictos; frontend presenta y solicita,
  nunca recompone la evidencia.
- **Aceptación backend:** original intacto, secuencia efectiva válida y autorización
  por recurso probadas.
- **Aceptación frontend:** motivo obligatorio, conflictos visibles y procedencia clara.

### Fase 7 — dashboard y reportes

**Estado backend: implementado.** Los contratos Zod, OpenAPI, consultas JSON y
exportaciones están disponibles; las interfaces y gráficas continúan como
entregable frontend independiente.

- **Backend:** agregados, filtros y generación PDF/Excel desde una proyección
  consistente; sin interpretar ausencia de registro como falta injustificada.
- **Contratos públicos:** métricas, filtros, paginación y descarga con permisos por
  rol.
- **Frontend:** dashboard, filtros, tablas y descargas; visualizaciones accesibles.
- **Dependencia:** definiciones de métricas se acuerdan antes de mocks; backend es la
  fuente del cálculo.
- **Aceptación backend:** reportes y API coinciden para el mismo snapshot y filtros.
- **Aceptación frontend:** no recalcula métricas, representa desconocidos y pasa
  pruebas de interacción.

### Fase 8 — extracción para auditor

Backend implementado. Consultar [Evidencia](EVIDENCE.md) para operación, límites y riesgos.

- **Backend:** ZIP de evidencia, manifiesto, segmento continuo, dependencias, claves,
  checkpoints y registro/hash de extracción; sin verificador ni dictamen.
- **Contratos públicos:** solicitud, estado y descarga exclusiva AUDITOR con alcance y
  advertencias.
- **Frontend:** flujo de extracción y descarga, estado de preparación y mensajes de
  alcance; ninguna función para “auditar” o declarar validez.
- **Dependencia:** formato del paquete y errores se estabilizan antes de la UI.
- **Aceptación backend:** hashes/manifiesto reproducibles, temporales protegidos y
  autorización probada.
- **Aceptación frontend:** sólo AUDITOR accede y entiende que un segmento puede incluir
  eventos de terceros.

### Fase 9 — producción

- **Backend/infraestructura:** imágenes reproducibles, Caddy/TLS, secretos, roles DB,
  backups cifrados, restauración, NTP, health y hardening.
- **Contratos públicos:** congelación/versionado de la API desplegada y documentación
  OpenAPI publicada; sin ampliar funcionalidad.
- **Frontend:** build productivo, manejo de errores de red/sesión, pruebas E2E de
  flujos disponibles y accesibilidad final.
- **Dependencia:** staging integra ambos builds; producción sólo recibe cambios
  aprobados.
- **Aceptación backend:** deploy/restore probados y checklist legal/Meta resuelto.
- **Aceptación frontend:** E2E contra staging y artefacto reproducible aprobado.

## Pruebas críticas compartidas

Backend cubre concurrencia de checadas/cierre, duplicados webhook, rollback de firma,
grants, cambios históricos, suspensión, salida desde permiso, mensajes atrasados,
corte y rotación. Frontend cubre autenticación, cambio obligatorio, expiración,
permisos visuales, formularios y errores. Las pruebas criptográficas son QA interno,
no una función de auditoría.

## Flujo Git

- `main`: producción.
- `staging`: cambios aprobados próximos a desplegar.
- `develop`: integración.
- `feature/backend-*` y `feature/frontend-*`: trabajo temporal por funcionalidad.
- `hotfix/*`: correcciones urgentes desde producción.

Los contratos compartidos se integran temprano en `develop`. No crear ramas
permanentes por equipo.

## Checklist antes de producción

Meta habilitada y webhook real probado; zona horaria y parámetros confirmados;
política legal/privacidad revisada; backup y retención acordados; restauración
probada; credenciales entregadas de forma segura; dominio/TLS, firewall, NTP, logs y
health checks; custodia de clave y referencia pública documentadas. No afirmar
cumplimiento legal ni GPS certificado.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.
