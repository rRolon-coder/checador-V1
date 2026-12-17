> [Fase 11 · horarios, límite semanal y comida](COMIDAS.md) amplía los movimientos de fase 10.

> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Incorporación al equipo frontend

## Fecha de contratación y número de seguridad social

ADMIN puede usar estos campos opcionales en POST /api/employees y
PATCH /api/employees/{id}. Ejemplo ficticio de alta:

```json
{
  "employeeNumber": "EMP-005",
  "fullName": "Ana Pérez",
  "hireDate": "2022-08-15",
  "socialSecurityNumber": "01234567890"
}
```

En edición, omitir conserva el dato y enviar null lo elimina. Usar una fecha
local YYYY-MM-DD sin conversión UTC y un campo de texto para los 11 dígitos
del NSS. El formato inválido devuelve 400 y un duplicado devuelve 409
EMPLOYEE_NSS_CONFLICT. No se consulta al IMSS.

La fecha aparece en listado y detalle, separada de createdAt. No cambia
calendarios ni genera ausencias. El NSS se entrega sólo a ADMIN al crear,
editar o consultar GET /api/employees/{id}. No se envía en listados ni al
auditor. No guardarlo en logs, analítica o almacenamiento del navegador.

## Producto y alcance

Checador es una instalación independiente para una empresa pequeña. Administra
cuentas, trabajadores y configuración histórica; la asistencia ordinaria se
registrará desde la aplicación web con ubicación autorizada. La web sirve para
administración, consulta, reportes y extracción de evidencia según rol. No es SaaS y
no incluye nómina, horas extra, QR/NFC, MFA ni checado web.

Las fases 0, 1 y 2 están implementadas. El backend de fase 3 está disponible; su
interfaz frontend sigue pendiente. Consultar `REQUIREMENTS.md` para distinguir
decisiones aprobadas de propuestas.

## Roles

- `ADMIN`: administra cuentas y, en fases posteriores, trabajadores y configuración.
- `EMPLOYEE`: tendrá acceso a su historial; no registra asistencia desde la web.
- `AUDITOR`: consulta y extrae evidencia en fases posteriores, sin modificar datos.

Una cuenta puede combinar `ADMIN` y `EMPLOYEE`. `AUDITOR` es exclusivo. El backend
autoriza todas las operaciones; ocultar una opción en UI no es una medida de
seguridad.

## Tecnologías existentes

- React 19 y TypeScript strict.
- Vite 7.
- React Router 7.
- TanStack Query 5 para estado remoto.
- Zod mediante `@checador/contracts`.
- Vitest, Testing Library y jsdom.
- CSS propio responsivo; Tailwind, shadcn y React Hook Form aparecen como opciones de
  arquitectura, pero no están instalados actualmente.

No añadir una librería visual, generador de cliente o manejador de formularios sin
una necesidad concreta y coordinación.

## Estructura relevante

```text
apps/frontend/src/api/         cliente HTTP por dominio
apps/frontend/src/auth/        contexto de sesión
apps/frontend/src/components/  componentes reutilizables
apps/frontend/src/pages/       pantallas y formularios
packages/contracts/src/        schemas Zod y tipos públicos
docs/                           requisitos, arquitectura y plan
```

`apps/frontend` pertenece al equipo frontend. No modificar `apps/backend`,
migraciones, infraestructura ni contratos públicos sin coordinación. Las reglas
locales están en `apps/frontend/AGENTS.md` y `packages/contracts/AGENTS.md`.

## Instalación y ejecución

Requisitos: Node.js 24 LTS y npm 11. Desde la raíz:

```powershell
npm ci
npm run build -w @checador/contracts
npm run dev -w @checador/frontend
```

El frontend abre en `http://127.0.0.1:5173`. Para trabajar contra la API real, el
equipo backend debe ejecutar PostgreSQL, migraciones, inicialización criptográfica y:

```powershell
npm run dev -w @checador/backend
```

También puede usarse `npm run dev` para ambos procesos. La instalación completa y
generación de claves están documentadas en el README.

### Variables de entorno

El frontend no consume actualmente variables `VITE_*`. Usa rutas relativas `/api`.
El proxy de `vite.config.ts` redirige esas rutas a `http://127.0.0.1:3000`. No copiar
secretos del backend al frontend ni exponerlos con prefijo `VITE_`: toda variable
incluida en el bundle es pública.

## API y contratos

- Base web: `/api`.
- OpenAPI: `http://127.0.0.1:3000/api/openapi.json` o `/api/openapi.json` mediante el
  proxy Vite.
- Contratos: importar desde `@checador/contracts`.
- No importar schemas Drizzle, servicios backend ni duplicar interfaces.

Ejemplo de fixture anticipado:

```ts
import { publicUserSchema } from '@checador/contracts';

export const userFixture = publicUserSchema.parse({
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  displayName: 'Administrador',
  enabled: true,
  mustChangePassword: false,
  roles: ['ADMIN'],
  createdAt: '2030-01-01T00:00:00.000Z',
  updatedAt: '2030-01-01T00:00:00.000Z',
});
```

Los fixtures deben satisfacer Zod, indicar que son simulados y eliminarse o
reemplazarse al integrar la API. No se incorpora Orval durante esta transición;
podrá evaluarse posteriormente si el contrato se estabiliza.

## Autenticación, cookies y CSRF

La API usa sesiones opacas en PostgreSQL, no JWT. El navegador recibe una cookie
`HttpOnly`, inaccesible para JavaScript. Todas las peticiones usan
`credentials: 'same-origin'`.

Flujo de login:

1. `GET /api/auth/csrf` crea/recupera la sesión anónima y devuelve `csrfToken`.
2. `POST /api/auth/login` envía usuario/contraseña y header `x-csrf-token`.
3. La respuesta contiene usuario público, roles, bandera
   `mustChangePassword` y un CSRF nuevo tras regenerar la sesión.
4. Si la contraseña es temporal, sólo se permite el cambio obligatorio.
5. Toda mutación y logout envían el CSRF de la sesión actual.
6. Un `401` autenticado se trata como sesión expirada; `403` puede significar rol
   insuficiente, CSRF inválido o cambio de contraseña requerido según `code`.

Desarrollo usa mismo origen mediante proxy, por lo que no hay CORS habilitado. No
apuntar el navegador directamente a `:3000` desde un origen distinto ni cambiar a
`credentials: 'include'` sin coordinación de seguridad con backend.

Errores públicos:

```json
{
  "code": "ACCESS_DENIED",
  "message": "No tienes permisos para realizar esta operación.",
  "requestId": "uuid",
  "details": []
}
```

`details` es opcional. La lógica cliente debe basarse en `code`, no comparar el texto
traducible de `message`.

## API actualmente disponible

| Método y ruta | Acceso | Uso |
|---|---|---|
| `GET /api/health/live` | Público | Proceso HTTP disponible. |
| `GET /api/health/ready` | Público | PostgreSQL y firma disponibles. |
| `GET /api/openapi.json` | Público | Especificación OpenAPI 3.1. |
| `GET /api/auth/csrf` | Público con cookie | Obtener CSRF. |
| `POST /api/auth/login` | CSRF | Iniciar sesión. |
| `POST /api/auth/logout` | Sesión + CSRF | Cerrar sesión. |
| `GET /api/auth/me` | Sesión | Consultar usuario y CSRF actuales. |
| `POST /api/auth/change-password` | Sesión + CSRF | Cambio obligatorio o voluntario. |
| `GET /api/users?search=` | ADMIN | Listar/buscar cuentas, sin paginación actual. |
| `POST /api/users` | ADMIN + CSRF | Crear cuenta temporal. |
| `GET /api/users/:id` | ADMIN | Consultar cuenta. |
| `PATCH /api/users/:id` | ADMIN + CSRF | Cambiar nombre, estado o roles. |
| `POST /api/users/:id/reset-password` | ADMIN + CSRF | Restablecer credencial temporal. |
| `POST /api/users/:id/revoke-sessions` | ADMIN + CSRF | Revocar sesiones. |

La fase 3 backend agrega recursos paginados en `/api/employees`, `/api/schedules` y
`/api/zones`, además de `/api/settings`. OpenAPI contiene el detalle completo,
filtros, ejemplos y operaciones anidadas de estados, teléfonos y asignaciones.
ADMIN puede mutar con CSRF; AUDITOR sólo consulta; EMPLOYEE no accede a estos
catálogos. El frontend debe usar fechas `effectiveFromDate` como fechas locales y
no convertirlas a UTC.

Antes de mostrar configuración en una instalación nueva, un ADMIN ejecuta una sola
vez `POST /api/settings/initialize`. Los valores iniciales publicados son 10/10
minutos de tolerancia, 120 minutos de gracia, 900 segundos de conversación y 300
segundos de recepción retrasada.

La fase 4 backend agrega `GET /api/attendance/state`,
`GET /api/attendance/days`, `GET /api/attendance/days/:id` y
`GET /api/attendance/days/:id/movements`. ADMIN y AUDITOR consultan cualquier
trabajador; EMPLOYEE queda restringido por el servidor a su trabajador vinculado y
pierde este acceso al quedar INACTIVE. Un trabajador SUSPENDED conserva consulta de
historial. No existe endpoint web para registrar movimientos.

La fase 6 backend agrega `GET /api/attendance/history`,
`GET /api/attendance/history/:employeeId/:workDate` y las mutaciones ADMIN
`POST /api/attendance/interventions/{justify|complete|correct|invalidate}`. El
detalle separa `original`, `effective` e `interventions`. En mutaciones se envía
`expectedRevision`; un `409` exige recargar antes de reintentar. Un movimiento
administrativo no tiene GPS ni evidencia WhatsApp. AUDITOR sólo consulta y EMPLOYEE
sólo accede a su historial.

La fase 7 backend agrega los siguientes endpoints de sólo lectura para ADMIN y
AUDITOR:

| Ruta | Resultado |
|---|---|
| `GET /api/analytics/calendar` | Calendario histórico paginado por trabajador y fecha. |
| `GET /api/analytics/dashboard/operational` | Conteos operativos para una fecha local. |
| `GET /api/analytics/dashboard/statistics` | Métricas, proporciones y series por periodo. |
| `GET /api/analytics/reports/:type` | Filas JSON paginadas de los cinco reportes. |
| `GET /api/analytics/reports/:type/export` | El mismo resultado completo en `xlsx` o `pdf`. |

Los tipos de reporte son `ATTENDANCE`, `PUNCTUALITY`, `TEMPORARY_EXITS`,
`INCIDENTS` e `INTERVENTIONS`. Todos requieren `from` y `to` como fechas locales y
aceptan `view=EFFECTIVE|ORIGINAL`. Los filtros comunes son `employeeId`,
`scheduleId`, `laborStatus`, `zoneId`, `dayStatus`, `classification` e
`interventionAction`; sólo producen efecto cuando son aplicables al reporte.

Una categoría `WORKDAY_NO_RECORD` no significa ausencia injustificada.
`CURRENT_IN_PROGRESS` tampoco debe mostrarse como incidencia. Duraciones y
porcentajes desconocidos llegan como `null`; el frontend no debe sustituirlos por
cero. Las proporciones incluyen `numerator` y `denominator`. Los archivos de fase 7
son reportes administrativos, no paquetes formales de evidencia de fase 8.

## Funcionalidad web implementada

- Login.
- Cambio obligatorio y voluntario de contraseña.
- Layout autenticado y navegación básica según roles.
- Gestión ADMIN de cuentas y roles.
- Pantallas de acceso denegado y sesión expirada.
- Página inicial de sesión sin dashboards funcionales.

## Funcionalidad pendiente

- Interfaces de trabajadores, teléfonos, estados, horarios, zonas y settings; sus
  contratos y endpoints backend de fase 3 ya están disponibles.
- Interfaces de historial, comparación original/efectiva y correcciones; los
  contratos backend de fases 4 y 6 ya están disponibles.

- Interfaces de dashboard, gráficas, filtros y descarga; los contratos y endpoints
  backend de fase 7 ya están disponibles.
- Interfaz de extracción para auditor. [API de fase 8 disponible](EVIDENCE.md).

No crear páginas o datos reales para módulos pendientes antes de acordar contratos.

## Seguridad en frontend

- Nunca almacenar contraseñas, CSRF, cookies o datos sensibles en localStorage,
  logs, URLs o fixtures versionados.
- No intentar leer la cookie HttpOnly.
- No renderizar HTML recibido sin sanitización.
- Tratar los permisos visuales como UX, no autorización.
- No mostrar hashes, claves, payloads criptográficos ni identificadores internos de
  sesión.
- Mostrar fechas con la semántica indicada por contrato; no convertir una fecha
  laboral a UTC como si fuera un instante.

## Colaboración con backend

1. Abrir trabajo en `feature/frontend-*` desde `develop`.
2. Para un módulo nuevo, revisar propuesta backend de rutas, Zod, errores, permisos,
   paginación y ejemplos.
3. Solicitar ajustes antes de implementar; no editar unilateralmente el contrato.
4. Integrar temprano el cambio de `packages/contracts` en `develop`.
5. Construir UI con fixtures Zod y después conectar `src/api`.
6. Reportar incompatibilidades con request/response, código de error, requestId y
   referencia OpenAPI, sin compartir secretos.
7. Ejecutar `npm run typecheck -w @checador/frontend`, pruebas y build antes de
   entregar.

`main` es producción, `staging` contiene cambios aprobados próximos a desplegar y
`develop` integra ambos equipos. No existen ramas permanentes de frontend/backend.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.


## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.

## Etapa 14 · Analítica laboral

ADMIN y AUDITOR pueden consultar GET /api/analytics/dashboard/workers?date=2026-12-17&status=ON_MEAL&page=1&pageSize=20
con search e incidentType opcionales. La respuesta CalendarResponse incluye workerStatus
(WORKING, ON_PERMISSION, ON_MEAL, OVERTIME_WORKING, estado de jornada cerrada
o categoría del calendario), incidentTypes y referencias históricas.

GET /api/analytics/reports/{type} y su variante /export?format=xlsx o pdf
aceptan también MEALS, OVERTIME, WEEKLY_SUMMARY y OVERTIME_ESTIMATES.
Ejemplo GET /api/analytics/reports/MEALS?from=2026-12-01&to=2026-12-17&mealStatus=MISSED
Solo ADMIN puede solicitar OVERTIME_ESTIMATES. Los importes MXN son cadenas
decimales. employeeSubtotal y grandTotal se repiten por fila para todo el filtro.
No sumarlos de nuevo. Los periodos activos e incompletos tienen amount nulo.

Calendario, estadísticas y reportes aceptan view ORIGINAL o EFFECTIVE (predeterminada),
mealStatus PENDING, STARTED, COMPLETED, MISSED o INCOMPLETE, overtimeStatus ACTIVE,
COMPLETED, AUTO_CLOSED o INCOMPLETE, incidentType y booleanos hasOvertime,
hasIncidents y justified (true o false). justified indica una justificación en el día.
Para estadísticas usar groupBy DAY, WEEK o MONTH. localDate es el inicio del grupo.
Las semanas empiezan el lunes. partialWeek identifica menos de siete fechas seleccionadas.

metrics contiene minutos scheduledMinutes, ordinaryMinutes, mealScheduledMinutes,
mealMinutes, permissionMinutes, overtimeMinutes, totalMinutes, lateMinutes,
earlyMinutes y availableMinutes. El saldo utiliza el contexto desde el lunes.
Los agregados suman valores conocidos y añaden sufijos Known y Unknown para conteos.
Los contadores dinámicos de estados ausentes equivalen a cero. Los prefijos son
worker_, meal_ y overtime_. Las horas fuera del horario ordinario solo se reconocen
como extraordinarias con inicio explícito. El cálculo ordinario recorta al horario
y descuenta una sola vez la unión de permisos y comida programada.
La superposición parcial de comida deja la duración neta indeterminada.
Los resultados son administrativos y no calculan nómina.

## Justificaciones individuales · 15B

ADMIN usa POST /api/attendance/interventions/justify con sesión y X-CSRF-Token.
Consultar antes el historial del día o el calendario efectivo. Enviar solo type y
movementId de cada elemento PENDING de incidents. movementId es null para una
incidencia diaria. Ejemplo de selección parcial:

    {"employeeId":"00000000-0000-4000-8000-000000000101","workDate":"2026-12-01","expectedRevision":0,"reason":"Traslado autorizado","scope":"DAY","incidents":[{"type":"LATE_ENTRY","movementId":"00000000-0000-4000-8000-000000000102"}]}

Omitir incidents selecciona las pendientes actuales dentro del alcance DAY
o MOVEMENT (este último exige movementId externo). Un día sin incidencias
mantiene la operación documental de jornada. Las incidencias posteriores
no se agregan a la selección. Conservar la revisión devuelta en effective.revision.
Un 409 exige recargar y revisar la selección.

POST /api/attendance/interventions/revoke-justification usa los mismos permisos.
Enviar employeeId, workDate, expectedRevision, reason y justificationId (UUID
de la intervención JUSTIFY). Revoca el conjunto completo. Ambos POST devuelven
201 con el detalle del historial. La ausencia revocada queda como NO_RECORD.

justificationStatus puede ser NOT_APPLICABLE, NONE, PARTIAL o FULL.
incidents contiene status PENDING, JUSTIFIED o RESOLVED_BY_CORRECTION y
justificationId. legacyJustificationIds identifica justificaciones históricas
sin desglose. Evitar atribuirlas a una incidencia particular.
En calendario justified indica cobertura completa. En el reporte INCIDENTS
cada fila representa una incidencia vigente, con su propio indicador.
Los filtros justified=true o false seleccionan días con al menos una incidencia
del estado solicitado. Un día parcial puede aparecer en ambas consultas.
Los agregados metrics incluyen coverage_PARTIAL, coverage_FULL, incident_PENDING
e incident_JUSTIFIED. Los contadores ausentes equivalen a cero.
