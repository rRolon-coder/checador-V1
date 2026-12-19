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

El alta frontend conserva la separación `POST /api/users` → `POST /api/employees`
y sólo incluye estos campos cuando fueron capturados. La edición laboral usa
`PATCH /api/employees/:id`: mantiene fuera del cuerpo los campos no modificados y
envía `null` cuando el administrador borra explícitamente la fecha o el NSS. El
mensaje `EMPLOYEE_NSS_CONFLICT` se presenta dentro del formulario sin descartar
los demás datos.

El NSS se presenta oculto por defecto como contraseña en alta, edición y detalle
autorizado. El control reutilizable usa el icono de visibilidad existente, ofrece
las etiquetas accesibles **Mostrar NSS**/**Ocultar NSS**, no envía el formulario y
restablece el estado oculto al cambiar de trabajador o montar nuevamente el
formulario. Usa `type="password"`, `inputMode="numeric"` y `autoComplete="off"`;
el valor sigue siendo un string de 11 dígitos y no se persiste en el navegador.

El contrato entrega la fecha en listado y detalle, separada de createdAt; la
interfaz administrativa la muestra en alta, edición y detalle laboral. No cambia
calendarios ni genera ausencias. El NSS se entrega sólo a ADMIN al crear,
editar o consultar GET /api/employees/{id}. No se envía en listados ni al
auditor. No guardarlo en logs, analítica o almacenamiento del navegador.

## Producto y alcance

Checador es una instalación independiente para una empresa pequeña. Administra
cuentas, trabajadores y configuración histórica; la asistencia ordinaria se
registra desde la aplicación web con ubicación autorizada. La web sirve para
administración, consulta, reportes y extracción de evidencia según rol. No es SaaS y
no incluye nómina, QR/NFC ni MFA. Las horas extraordinarias están disponibles en
backend desde la fase 13 y el frontend ya integra su configuración general, tarifas,
autorizaciones individuales desde Administración de usuarios y el inicio de horas
extra desde la vista del trabajador; la administración de periodos y reportes sigue
pendiente. El canal ordinario anterior de
WhatsApp quedó retirado; sus configuraciones y evidencias históricas se conservan
para consulta y extracción, pero no se integran nuevos flujos de WhatsApp.

Las fases 0, 1 y 2 y el backend de fases 3 a 8 están implementados. Las fases 10 a
15B de backend tienen contratos y APIs disponibles; el frontend
integra cuentas, alta laboral vinculada, cambios de estado, horarios, zonas y
consultas administrativas de historial y dashboard, con las limitaciones descritas
en sus secciones. La configuración general, tarifas, autorizaciones individuales y el
inicio de horas extra del trabajador ya están integrados; la gestión de periodos,
analítica, correcciones, reportes y el resto de la gestión laboral requiere integración
frontend. La extracción de evidencia de fase 8 ya está
disponible en backend; su integración en el panel del auditor ya permite solicitar
y descargar el ZIP. Las fases 10 a 12 de backend están disponibles como contratos
y API; su integración visual se enumera como pendiente y no forma parte de este
documento de implementación. Esto incluye horas extraordinarias, analítica laboral
y justificaciones individuales.
Consultar `REQUIREMENTS.md` para distinguir decisiones aprobadas de propuestas.

## Pendientes arrastrados del bloque 6

- **Validación operativa de geolocalización:** en una prueba local el navegador
  solicitó permiso de ubicación, pero el registro de asistencia no llegó a
  completarse en un dispositivo compatible. Falta repetir y validar este flujo
  operativamente; el bloque 7 no modifica su implementación.
- **Ajuste visual del botón de checado:** queda pendiente comparar el botón con
  el nodo `200:352` de Figma cuando el MCP permita consultarlo. El bloque 7
  conserva el diseño existente y no intenta resolver este ajuste.

## Roles

- `ADMIN`: administra cuentas, trabajadores y configuración; dispone de consultas,
  correcciones y reportes en backend, con integración web parcial.
- `EMPLOYEE`: consulta estado actual, movimientos del día e historial propio desde
  las vistas web integradas y registra asistencia desde la web con ubicación,
  cuando tiene cuenta vinculada y contraseña definitiva. La presentación en zona
  horaria de instalación sigue pendiente del contrato.
- `AUDITOR`: dispone de consultas laborales, asistencia y reportes en backend;
  dispone además de la API exclusiva de evidencia de fase 8, conectada a su panel web mediante descarga ZIP. No modifica datos.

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
historial. La fase 10 añade `GET /api/attendance/me/state` y
`POST /api/attendance/me/movements`: EMPLOYEE registra desde la web los seis
movimientos (`CHECK_IN`, `CHECK_OUT`, `TEMPORARY_EXIT`, `TEMPORARY_RETURN`,
`MEAL_START` y `MEAL_END`) con ubicación, CSRF e idempotencia; no se debe reutilizar el flujo
anterior de WhatsApp.

Los contratos `attendance.ts` distinguen movimientos (`CHECK_IN`, `TEMPORARY_EXIT`,
`TEMPORARY_RETURN`, `MEAL_START`, `MEAL_END`, `CHECK_OUT`), estado operativo
(`OUTSIDE`, `WORKING`, `ON_PERMISSION`, `ON_MEAL`) y estado de jornada (`OPEN`,
`COMPLETED`, `INCOMPLETE`). Ninguno
sustituye el estado laboral ni `user.enabled`. La consulta de estado devuelve
`employeeId`, `workDate`, `dayId` nullable y movimientos disponibles; no autoriza
agregar botones web de checado. `/days` pagina jornadas, no movimientos: admite
`employeeId`, `from`, `to` y `status`; el detalle devuelve los movimientos del día.

La fase 5 de WhatsApp quedó retirada por backend. No se deben crear nuevas
pantallas, llamadas al webhook, configuración de Meta ni fixtures de proveedor.
Las conversaciones, inbox/outbox, suscripciones y credenciales se eliminan en la
migración de retirada; la evidencia histórica y la configuración de sólo lectura
se conservan para historial y extracción. El registro nuevo usa exclusivamente la
API web personal.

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
`INCIDENTS` e `INTERVENTIONS`. Los reportes y estadísticas requieren `from` y `to`
como fechas locales y aceptan `view=EFFECTIVE|ORIGINAL` (EFFECTIVE por defecto).
El calendario requiere `from`/`to` y admite trabajador, horario y estado laboral;
el dashboard operativo usa `date` opcional, no el rango ni `view`. Los filtros comunes son `employeeId`,
`scheduleId`, `laborStatus`, `zoneId`, `dayStatus`, `classification` e
`interventionAction`; sólo producen efecto cuando son aplicables al reporte.

Una categoría `WORKDAY_NO_RECORD` no significa ausencia injustificada.
`CURRENT_IN_PROGRESS` tampoco debe mostrarse como incidencia. Duraciones y
porcentajes desconocidos llegan como `null`; el frontend no debe sustituirlos por
cero. Las proporciones incluyen `numerator` y `denominator`. Los archivos de fase 7
son reportes administrativos, no paquetes formales de evidencia de fase 8.

La fase 10 añade el checado web personal; la fase 11 añade horarios de comida y
límite ordinario semanal; la fase 12 añade suscripciones y recordatorios Web Push.
Las fases 13 a 15B agregan horas extraordinarias, analítica laboral y justificaciones
individuales con revocación. El backend ya expone estos contratos; el frontend integra
la configuración, tarifas, autorización individual y el inicio de horas extra, mientras
que la gestión completa de periodos, la analítica y las justificaciones continúan pendientes.

## Funcionalidad web implementada

- Login.
- Cambio obligatorio y voluntario de contraseña.
- Layout autenticado y navegación básica según roles.
- Gestión ADMIN de cuentas y roles.
- Administración de cuentas con tabla responsive, búsqueda local por nombre de cuenta,
  nombre laboral, número de empleado o usuario y filtros por rol y estado operativo.
  Los iconos abren edición, restablecimiento de contraseña y gestión de estado
  laboral/acceso (habilitación y revocación de sesiones). No hay eliminación de cuentas.
  “Registrar usuario” abre un modal accesible sobre el panel. Cancelar o Escape
  limpia el formulario; durante el envío se bloquean el cierre y los envíos duplicados.
  Para roles sin EMPLOYEE, al crear la cuenta se actualiza el listado y se cierra el
  modal. Para EMPLOYEE (incluido ADMIN+EMPLOYEE), exige número de empleado único
  de 1 a 40 caracteres y valida ambos contratos antes de crear la cuenta. Después
  crea el trabajador con el UUID devuelto, reutilizando el nombre visible como
  nombre completo. El backend establece ACTIVE; sólo se cierra al completar el alta y, si se proporcionó, el teléfono opcional
  descrito más abajo, actualizando las consultas de usuarios y trabajadores. Los errores
  mantienen los datos para corregirlos. Conserva usuario, nombre visible (obligatorio
  en la API aunque no figure en el mockup), contraseña temporal y roles compatibles.
  La tabla obtiene el número real consultando todas las páginas de `/api/employees`
  y relacionando `employee.userId` con `user.id`; muestra `—` sin trabajador vinculado.
  Las consultas se invalidan al registrar o editar cuentas/perfiles; la asistencia
  se consulta automáticamente cada 60 segundos mientras la vista está activa. Si falla la consulta laboral se muestra un
  aviso sin ocultar las cuentas ni presentar filtros incompletos como resultados completos.
  El estado mostrado es operativo: En jornada, Fuera con permiso o Fuera de jornada;
  no representa la habilitación de la cuenta ni el estado laboral.
- Pantallas de acceso denegado y sesión expirada.
- Dashboard exclusivo ADMIN en `/`, con menú lateral responsive, filtros reales y
  logout. EMPLOYEE se dirige a `/employee`; AUDITOR se dirige a `/auditor`.
  Configuración dispone de Horarios laborales en /admin/settings; Zonas autorizadas
  y Configuración general quedan pendientes. Historial mantiene su ruta ADMIN.

### Dashboard ADMIN — integración de consulta

Referencia Figma `68:1004` (Inicio) y `67:700` (menú abierto). Se conserva su
composición. Reutiliza `getUserAttendance` y la clave `['users', 'attendance']`:
`GET /api/analytics/dashboard/operational` resuelve la fecha local y
`GET /api/analytics/calendar?from=…&to=…` recorre todas las páginas de ese día.
El calendario ya incluye número y nombre laboral; no se duplica con `/api/employees`
ni `/api/attendance/days`. Los filtros y conteos se aplican al conjunto completo:
Activos cuenta `laborStatus=ACTIVE`; los otros cuentan WORKING, ON_PERMISSION y
OUTSIDE respectivamente. No son categorías excluyentes entre sí ni se calculan
restando activos, completadas o suspendidas. Un error muestra desconocido, no cero.

Las tarjetas filtran la lista, permiten quitar el filtro y reinician su página.
La lista pagina localmente seis colaboradores. Sólo para los visibles con jornada
original o intervenciones consulta `/api/attendance/history/:employeeId/:workDate`,
como máximo tres solicitudes simultáneas y seis detalles por página. Muestra horas
efectivas en zona de instalación, último movimiento efectivo, y procedencia
administrativa identificada; no muestra movimientos invalidados como vigentes.
No se confunde Fuera de jornada con jornada terminada. Los estados operativos usan
la representación visual compartida; las tarjetas de filtro mantienen sus SVG azules.

`GET /api/analytics/dashboard/statistics?from=…&to=…&view=ORIGINAL` proporciona
`entries.ratioOnTime.denominator` y `exits.ratioOnTime.denominator` para las entradas
y salidas definitivas ordinarias de hoy. Son totales de movimientos, incluso sin
clasificación; no sumas de clasificaciones ni conteos de jornadas completadas.
La vista ORIGINAL excluye movimientos agregados por intervención; estas cifras no
pretenden representar la asistencia efectiva corregida. La fecha procede siempre
del servidor. Actualizar y el refresco cada 60 segundos renuevan los datos y sus
detalles; la hora visible es generatedAt en la zona IANA recibida. No hay actualización
push ni instantánea transaccional entre páginas y detalles.

Actividad reciente sigue pendiente: ni días ni history ofrecen un listado global
ordenado y paginado por movimiento que incluya los seis tipos y su procedencia.
No se presenta la actividad de la página visible como si fuera global. Se necesita
un endpoint agrupado con nombre/número, tipo, hora efectiva, procedencia y paginación.
Los reportes de puntualidad sólo cubren entradas y salidas definitivas; no sustituyen
esa consulta. Los controles de actividad permanecen deshabilitados. Para escalas
mayores conviene que calendario incluya los resúmenes de movimientos y evitar
consultas por detalle; hoy se limita a los seis colaboradores visibles.

## Pendientes de integración — frontend de fase 7 y backend de fase 8

Esta revisión contrasta rutas, contratos, OpenAPI y consumidores existentes; no
certifica ejecución funcional. Administración de usuarios, historial ADMIN,
dashboard y ambas vistas EMPLOYEE ya consumen datos reales. Sus limitaciones
siguen detalladas en las secciones por pantalla; no deben volver a clasificarse
como pantallas enteramente desconectadas. `IMPLEMENTATION.md` conserva estados
frontend generales pendientes por fase, no un inventario actualizado por pantalla.

### 1. Funcionalidades integrables con el backend actual

Disponibilidad técnica no equivale a aprobación de una nueva interfaz. Las
mutaciones siguientes requieren ADMIN y CSRF; sus lecturas laborales permiten
ADMIN/AUDITOR, no EMPLOYEE puro.

| Capacidad sin interfaz completa | API disponible | Pendiente frontend |
|---|---|---|
| Edición del perfil laboral y vinculación de un perfil existente | `PATCH /api/employees/:id`, `PUT /api/employees/:id/account` | Edición laboral y vínculo explícito; no confundir con alta vinculada y recuperación parcial ya implementadas. |
| Teléfono vigente e historial | `GET/POST /api/employees/:id/phones`, `DELETE /api/employees/:id/phones/current` | Alta, sustitución y desvinculación; un teléfono activo por trabajador y unicidad E.164. |
| Historia/configuración laboral | `GET /api/employees/:id/status`, `GET /api/employees/:id/configurations` | Consulta histórica; el cambio de estado actual ya existe en el modal. |
| Catálogos y versiones | `/api/schedules`, `/api/zones`, `/:id/versions`, `/:id/deactivate` | Horarios integrado en Configuración provisional; gestión de zonas pendiente. |
| Asignaciones | `POST/DELETE /api/employees/:id/schedule`, `GET /:id/schedule/history`, `POST /:id/zones`, `DELETE /:id/zones/:zoneId`, `GET /:id/zones/history` bajo `/api/employees` | Asignación y consulta histórica por trabajador. |
| Configuración | `GET /api/settings/{current,history,programmed}`, `POST /api/settings/{initialize,workforce}` | Tolerancias, corte, límite semanal, comida y recordatorios Web Push; no incluye opciones retiradas de WhatsApp. |
| Checado web personal | `GET /api/attendance/me/state`, `POST /api/attendance/me/movements` | Servicios y botones provisionales integrados; el diseño definitivo depende de la propuesta Figma pendiente de lectura por límite MCP. |
| Horarios de comida | `POST /api/schedules/preview`, campos `mealStartTime`/`mealEndTime` y movimientos `MEAL_START`/`MEAL_END` | Configuración, resumen semanal y tipos visuales integrados; registro desde la vista y avisos siguen pendientes. No inferir comida desde motivos libres. |
| Web Push | `/api/push/config`, `/api/push/subscriptions`, `/api/push/subscriptions/:id/test` | Permiso, suscripción, dispositivos, revocación, service worker y recepción de recordatorios. |
| Intervenciones administrativas | `POST /api/attendance/interventions/{justify,complete,correct,invalidate}` | Editor ADMIN, motivo, `expectedRevision` y recuperación de conflictos 409. |
| Comparación original/efectiva | `GET /api/attendance/history/:employeeId/:workDate` | Comparación exhaustiva e historial de intervenciones; la representación efectiva ya está integrada. EMPLOYEE sólo consulta lo propio. |
| Reportes y análisis adicionales | `GET /api/analytics/reports/:type`, `GET /api/analytics/reports/:type/export`, calendario y estadísticas | Módulo provisional `/admin/reports` para ADMIN; calendario y estadísticas siguen integrados sólo donde ya existían. No sustituir la extracción de evidencia. |

Los cinco tipos de reporte son ATTENDANCE, PUNCTUALITY, TEMPORARY_EXITS, INCIDENTS e
INTERVENTIONS. Requieren `from` y `to`; permiten `employeeId`, `scheduleId`, `zoneId`,
`laborStatus`, `dayStatus`, `classification`, `interventionAction` y la vista
`ORIGINAL`/`EFFECTIVE`, además de paginación y exportación `xlsx`/`pdf`.
Los endpoints analíticos ya se usan parcialmente en dashboard y usuarios; no falta
integrar nuevamente sus conteos existentes. El núcleo criptográfico de fase 2,
claves y jobs son infraestructura/operaciones internas, no pantallas faltantes que
deban añadirse automáticamente. La fase 1 ya tiene flujos de cuentas y sesiones;
su revisión de errores y compatibilidad con gestores requiere QA específico.

La extracción de evidencia también es integrable con la API de fase 8 disponible;
el panel ya solicita el ZIP y limita con las fechas únicamente su reporte de
asistencia, según contrato; la cadena se exporta completa. Véanse la sección AUDITOR y [Evidencia](EVIDENCE.md). No se requiere
implementar otro endpoint de reportes para habilitarla.

### 2. Pendientes de soporte backend

- **Horas del trabajador:** state/history no exponen timezone de instalación;
  analytics sí, pero no permite EMPLOYEE. Las horas propias siguen explícitamente
  en UTC hasta disponer de un contrato autorizado con zona IANA.
- **Historial:** falta filtro remoto por movimiento y paginación/total por
  movimientos. Se conserva paginación por jornadas y filtro deshabilitado.
  History exige empleado en el servicio aunque el query schema lo haga opcional;
  la vista ADMIN global basada en days no incluye días exclusivamente
  administrativos. Hace falta consulta global completa sin descargar todo.
- **Actividad reciente:** falta listado global eficiente y ordenado de movimientos,
  con trabajador, hora, procedencia y paginación. No usar detalles de una página
  como actividad global. Las consultas separadas no garantizan snapshot común.
- **Columnas:** Plataforma representa procedencia, no dispositivo; este último no
  está expuesto. Nombres históricos tampoco se proporcionan. Cuentas sin perfil
  no tienen employeeNumber; conservar guion, sin inventar consecutivos.
- **Canal anterior:** WhatsApp, Meta, webhook, workers y configuración de conversación
  son obsoletos para nuevos flujos. No reintroducirlos en la interfaz; sólo tratar
  la procedencia histórica cuando la API la devuelva.
- **Asistencia web, comida y Push:** el backend ya dispone de rutas y contratos;
  lo pendiente es integrar las pantallas y el service worker, validar permisos,
  estados, ubicación, límites y errores con fixtures y pruebas coordinadas.

### 3. Pendientes de diseño o confirmación del equipo

- Ubicación de gestión laboral, teléfonos, horarios, zonas y settings: no está
  aprobada una pantalla independiente ni su inclusión en los modales de cuenta.
- Definir edición de fullName frente a displayName: son campos distintos y editar
  la cuenta no sincroniza el perfil. La recuperación de alta parcial ya existe.
- Aprobar interacción de correcciones/comparación y presentación de reportes antes
  de añadir interfaces, aunque sus APIs estén disponibles.
- Auditor: conservar únicamente fechas opcionales y Extraer datos. La API de fase 8
  ya define secuencias y periodo de reporte por separado; confirmar la traducción
  de los selectores, especialmente una sola fecha y el aviso de alcance completo.
  El botón ya está conectado: una sola fecha se rechaza, sin completar rangos
  arbitrarios. No se usa exportación convencional. Ver sección AUDITOR.
- El MCP de Figma volvió a rechazar `115:140` por límite del plan en esta revisión;
  no se afirma nueva verificación visual. Se mantiene la pantalla existente y la
  descripción del usuario. Persisten la validación pendiente de guía `93:56` y del
  recordatorio `170:521`, sin convertir propuestas en requisitos aprobados.

### 4. Pruebas funcionales pendientes y nota sobre el proveedor retirado

La integración fake/Meta, el webhook y los workers de WhatsApp son documentación
histórica y ya no forman parte de la preparación frontend. No configurar
`WHATSAPP_PROVIDER`, `WHATSAPP_WORKER_ENABLED`, Meta ni `POST /api/webhooks/whatsapp`.
El teléfono se conserva como dato de contacto editable, junto con sus endpoints,
validaciones e historial vigentes; no es requisito para registrar asistencia.

Las verificaciones futuras del flujo ordinario deben utilizar el contrato web vigente,
una cuenta EMPLOYEE vinculada, ubicación actual y los errores publicados por backend.
La QA pendiente conserva carga/error, permisos, suspensión, cuenta sin vínculo,
ADMIN+EMPLOYEE, acceso propio, responsive y fechas; no incluye mensajería ni
confirmaciones de proveedor.

Fuentes de esta revisión: `apps/backend/src/app.ts`; rutas de employees, schedules,
zones, settings, attendance, corrections y reports; `src/phase3-openapi.ts` a
`src/phase7-openapi.ts`; `packages/contracts/src/{attendance,corrections,reports}.ts`;
`apps/frontend/src/api/` y `pages/AuditorPage.tsx`; README; REQUIREMENTS RF-09 e
IMPLEMENTATION fases 3–8. No se ejecutaron pruebas, migraciones ni escrituras de
negocio durante esta revisión.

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

### Modal de estado laboral y acceso

El tercer icono de Acciones abre un modal independiente que resuelve la vinculación
por `userId` mediante `GET /api/employees?page=&pageSize=100`, recorriendo páginas.
Usa el ID del trabajador en `POST /api/employees/:id/status`: baja temporal
(`SUSPENDED`, motivo obligatorio de hasta 500 caracteres y fecha final opcional),
baja definitiva (`INACTIVE`) y reactivación (`ACTIVE`, para suspendidos/inactivos).
Las dos últimas admiten motivo opcional. La suspensión es inmediata; con fecha final
la reactivación automática se programa para el día siguiente en la zona de instalación,
y sin fecha final es manual. La baja definitiva permite reactivación manual.

Las opciones independientes de habilitación (`PATCH /api/users/:id`) y revocación
(`POST /api/users/:id/revoke-sessions`) también están disponibles sin trabajador.
Los cambios laborales no modifican `enabled` ni revocan sesiones. El modal agrega
los campos autorizados que no aparecen en Figma, conserva datos ante errores,
bloquea envíos duplicados y cierre durante el envío, e invalida cuentas y trabajadores
al completar antes de cerrarse. También se invalida la consulta de asistencia de la
tabla; el estado laboral y la habilitación se consultan en el modal.

### Asistencia integrada en Administración de usuarios

La tabla consulta `GET /api/analytics/dashboard/operational` para obtener la fecha
local de la instalación y `GET /api/analytics/calendar` con `from=to=localDate`,
`page` y `pageSize=100`. Ambos permiten ADMIN/AUDITOR; esta pantalla mantiene su
acceso exclusivo ADMIN. Se recorren todas las páginas antes de publicar el resultado,
sin peticiones individuales a `/api/attendance/state`. La unión utiliza
`employee.userId = user.id` y `calendar.employeeId = employee.id`.

`operationalState` determina las tres etiquetas y el filtro. `originalStatus`
permite indicar en el detalle accesible si la jornada finalizó (`COMPLETED`) o fue
cerrada incompleta (`INCOMPLETE`, sin afirmar una salida registrada). La ausencia
de `originalDayId` indica que no hay jornada registrada para esa fecha. Sin vínculo
o ante errores se muestra `—`; nunca se deduce asistencia de `enabled` o `laborStatus`.
El calendario aporta el estado operativo original, no un estado reconstruido desde
correcciones administrativas.

Número y nombre completo proceden del perfil laboral; sin perfil se usa
`displayName`. Ambos nombres son buscables y, si difieren, el nombre de cuenta se
explica en el título de la celda. Son campos independientes: editar la cuenta no
sincroniza `fullName`. Definir su edición conjunta requiere coordinación y no se
añaden campos laborales a los modales.

La consulta TanStack Query `['users', 'attendance']` se invalida con las operaciones
existentes sobre cuentas y perfiles y se refresca cada 60 segundos con la vista
activa. No hay botón Actualizar permanente; los errores ofrecen reintento por consulta. Los filtros locales operan sobre las colecciones completas. Una falla
de asistencia deshabilita el filtro operativo y muestra un aviso; una falla de
perfiles impide búsquedas incompletas por nombre laboral/número.

Limitaciones para coordinar con backend: el calendario paginado no garantiza una
instantánea entre páginas y su implementación calcula el conjunto antes de paginar;
para grandes volúmenes conviene una consulta agrupada de estado actual más ligera.
Se requiere una consulta adicional para resolver la fecha del servidor. No existe
actualización en tiempo real en esta pantalla. Se conservan las decisiones pendientes
de ubicación de teléfonos, horarios y zonas.

### Recuperación del alta laboral parcial

El registro usa `POST /api/users` seguido de `POST /api/employees`; no es una
transacción conjunta. Si falla la cuenta, no se intenta crear al trabajador. Si
falla el segundo paso, se conserva el UUID confirmado, se bloquean los datos de la
cuenta y se borra la contraseña del estado del formulario. El administrador puede
corregir el número y reintentar únicamente el perfil; la unicidad la valida el
backend. Antes de crearlo se consulta la vinculación para reconocer una operación
que se hubiera confirmado aunque se perdiera su respuesta.

Cerrar el modal descarta el número sin guardar, pero no elimina ni deshabilita la
cuenta. Tras cerrar, navegar o recargar, se puede retomar desde «Administrar acceso»
de una cuenta EMPLOYEE sin trabajador, mediante «Completar perfil de trabajador».
Este acceso reutiliza el modal y el UUID de la cuenta existente; no almacena
contraseñas ni pendientes en el almacenamiento del navegador. Si se pierde la
respuesta del alta de la propia cuenta, debe comprobarse el listado actualizado
para recuperarla desde este mismo acceso, sin asumir un UUID ni crear otra cuenta.


### Historial de asistencia ADMIN — integración de consulta

Ruta protegida `/admin/attendance`, accesible desde el sidebar para ADMIN, basada
en Figma `70:2186` (1440px, enfoque Desktop First). Reutiliza header, sidebar,
fuentes, tokens e iconos existentes; calendario y separador de fechas se exportaron
como SVG originales desde el MCP. La tabla conserva las siete columnas del diseño
(Número, Nombre completo, Movimiento, Fecha, Hora, Plataforma, Motivo), con un
contenedor de 577px de altura mínima en escritorio. En pantallas menores los filtros
se apilan y la tabla permite desplazamiento horizontal sin desbordar la página.

La tabla consume `GET /api/attendance/days` para todos los trabajadores y
`GET /api/attendance/history?employeeId=…` al seleccionar uno. El servicio de
historial exige employeeId aunque el contrato lo declare opcional. Ambas consultas
reciben `from`, `to`, `page` y `pageSize=10`; los filtros de trabajador y fechas se
aplican en servidor, no sobre la página visible. El selector reutiliza `listEmployees`
con todas sus páginas. Aplicar filtros también permite actualizar/reintentar.

Cada página consulta `GET /api/attendance/history/:employeeId/:workDate` con un
máximo de tres solicitudes concurrentes, hasta diez detalles por página. No descarga
todo el historial ni consulta además `/days/:id/movements`, pues sería redundante
y omitiría movimientos administrativos. Si falla un detalle no publica una página
parcial. La navegación pagina **jornadas** y muestra únicamente página actual y
total de páginas, sin presentar un total de movimientos. Los controles compactos se ubican
en la esquina inferior derecha, muestran página actual/total y se ocultan si hay
una sola página o ninguna jornada. En móvil conservan áreas táctiles de 44px.
Los controles de paginación son necesarios para acceder al resultado completo;
Figma no especifica su presentación. No se agregan exportaciones ni edición.

Número y nombre usan employeeNumber/fullName; Movimiento usa los seis tipos del
contrato; Fecha/Hora usan effectiveAt en la zona IANA obtenida de
`GET /api/analytics/dashboard/operational`; Motivo usa reason (guion si falta).
Plataforma muestra la procedencia ORDINARY/ADMINISTRATIVE como Ordinaria/Administrativa,
no inventa MOBILE ni dispositivo. Se muestran los movimientos de la proyección
efectiva y se identifican los invalidados y los intervenidos. No se fabrica un
movimiento por cierre automático o justificación sin checadas. La tabla no contiene
columnas de horario programado o estado laboral y no se agregan. Los iconos azules
existentes se reutilizan; no se recalculan clasificaciones ni estados de jornada.

Limitaciones pendientes de coordinación:
- Todos los trabajadores sólo incluye jornadas con registro ordinario y sus
  intervenciones; seleccionar un trabajador permite incluir
  jornadas exclusivamente administrativas. Esta limitación se conserva en documentación,
  sin mensajes técnicos dentro de la tabla. Hace falta permitir history sin
  employeeId para una consulta administrativa completa agrupada.
- Tipo de movimiento permanece deshabilitado con la indicación «Próximamente disponible»: ninguno de estos
  listados admite ese filtro. Se requiere un listado paginado de movimientos con
  filtros globales, procedencia, total de movimientos, datos del trabajador y zona
  horaria, o un detalle agrupado que evite las consultas individuales acotadas.
- No hay instantánea garantizada entre listado y detalles. Los nombres son los
  actuales del catálogo, no versiones históricas. El dispositivo/plataforma no se
  expone en los contratos. Comparación exhaustiva original/efectivo e interfaces de
  corrección siguen pendientes de diseño, sin modificar ni ocultar evidencia.

Se manejan carga y error por separado. Cuando no hay movimientos se muestra
«No se encontraron registros de asistencia», centrado y discreto. Se conserva el
encabezado Plataforma de Figma: representa procedencia, no dispositivo. Se conservan los permisos exclusivos ADMIN de esta ruta y su
comportamiento responsive; no se integran las pantallas EMPLOYEE/AUDITOR aquí.


### Pantalla principal AUDITOR

`/auditor` es exclusiva AUDITOR y reproduce Figma `115:140`: cabecera con logo
compacto, Panel de auditoría y cierre de sesión; título Datos para auditoría,
fechas opcionales y Extraer datos. No hay sidebar, navegación a catálogos ni
interacciones de prototipo en ese nodo. Se usa Desktop First con adaptación móvil;
Poppins para campos/botón e Inter para cabecera/títulos según las propiedades de
Figma. Ambos tipos ya están disponibles en el proyecto. Los SVG compactos de logo
y descarga se exportaron del MCP; calendario, chevron y logout se reutilizan.

El login existente llega a `/`; HomePage redirige AUDITOR a `/auditor`. El guard
mantiene el cambio obligatorio de contraseña antes de permitir el acceso, incluso
por URL directa. Después de cambiarla, el flujo existente vuelve a `/` y se aplica
la misma redirección. ADMIN conserva su inicio; EMPLOYEE tiene su vista propia descrita a continuación. La carga de sesión,
sesión ausente/expirada y autorización reutilizan AuthProvider y ProtectedRoute.

Integración real: `GET /api/auth/me` y `POST /api/auth/logout` con CSRF; login y
cambio de contraseña conservan `/api/auth/csrf`, `/api/auth/login` y
`/api/auth/change-password`. Logout muestra progreso, bloquea el botón durante la
solicitud y conserva el panel con error en español si falla.

AUDITOR puede leer employees (incluidos estados, teléfonos y asignaciones),
schedules, zones y settings mediante sus GET actuales. No puede administrar
cuentas (`/api/users` es ADMIN) ni ejecutar las mutaciones laborales ADMIN. Esos
catálogos no aparecen en el diseño del panel, por lo que no se consultan ni se
agregan pantallas para ellos. También tiene acceso backend de lectura a asistencia,
historial y analytics/reportes de fases 4, 6 y 7. La exportación PDF/Excel de fase 7
no implementa el botón Extraer datos ni sustituye el ZIP de evidencia de fase 8.

Backend disponible: `POST /api/evidence/exports` exige sesión AUDITOR y CSRF y
responde directamente un ZIP (`application/zip`, Content-Disposition attachment).
Se envía `{}` para cadena completa o `sequenceFrom` y `sequenceTo` juntos, como
cadenas decimales positivas e inclusivas, para un segmento continuo. No convertir
secuencias bigint a Number. Los contratos están en
`packages/contracts/src/evidence.ts` y OpenAPI en `src/phase8-openapi.ts`.

También están disponibles, exclusivamente para AUDITOR, las consultas paginadas
`GET /api/evidence/events`, `/checkpoints`, `/public-keys` y `/exports`. Events y
checkpoints admiten límites inclusivos en sus respectivas secuencias; page/pageSize
son comunes, con máximo 100. Estos recursos no implican nuevas pantallas aprobadas.
GET exports muestra resultados GENERATED/FAILED: GENERATED acredita generación,
no recepción del archivo por el usuario. No existe un job asíncrono de preparación,
polling de progreso ni endpoint separado para volver a descargar un ZIP persistido.
La generación actual es síncrona en memoria; frontend deberá mostrar carga y manejar
error/descarga binaria, sin inventar estados de servidor.

El paquete incluye eventos, dependencias, configuraciones/versiones, correcciones,
reportes legibles, claves, checkpoints y documentación técnica. Usa una instantánea
REPEATABLE READ READ ONLY, manifiesto firmado y hashes; registra el resultado/hash
del ZIP en audit_exports y no conserva el archivo. Se requiere advertir antes de
extraer que contiene datos de terceros, teléfonos y ubicaciones: el tramo global no
se filtra por trabajador. Detalles, formato, límites de memoria y riesgos operativos
se mantienen en [EVIDENCE.md](EVIDENCE.md), sin duplicarlos aquí. La migración 0008 es
un requisito de operación backend, no una acción ejecutada al resolver este merge.

Integración frontend: `api/evidence.ts` usa fetch binario con cookie same-origin,
CSRF y validación extractionSchema; mantiene intacto el cliente JSON y las otras
pantallas. Extraer datos usa TanStack Mutation, sin reintento automático y con
bloqueo de solicitudes duplicadas, fechas y logout durante la operación. Se muestran
preparación, recepción del cuerpo, error y entrega al navegador; no progreso ficticio.
401 dispara el evento global de sesión expirada y 403 muestra el error público.

Se exige respuesta application/zip no vacía y nombre válido de Content-Disposition
(filename o filename* UTF-8), se crea un Blob URL y se entrega a un enlace download.
El Blob no se descomprime, reconstruye ni filtra; no se valida criptográficamente
su contenido desde el frontend. El URL se libera después de entregar la descarga.
El éxito dice archivo recibido y descarga solicitada al navegador, no confirma que
el usuario lo haya guardado. Un fallo de red no prueba que la generación no se
registrara en backend; un reintento manual puede generar una extracción nueva.

Incompatibilidades/dudas vigentes: el título Panel de auditoría no autoriza ejecutar
una auditoría, verificar evidencia ni emitir dictámenes. Figma ofrece dos fechas
opcionales, pero la API separa el segmento criptográfico por secuencia del filtro
`report`. Si se incluye report, requiere from/to como fechas locales, hasta 367 días
inclusivos, y permite vista ORIGINAL/EFFECTIVE y filtros publicados; el calendario
excluye días futuros. Las correcciones se seleccionan por fecha laboral aunque se
registren después. Sin report se incluye todo el calendario disponible hasta hoy,
incluso al pedir sólo un segmento de eventos.

Comportamiento integrado de los selectores:
- Ambos vacíos: POST con {}, sin fechas predeterminadas por el cliente.
- Sólo inicio o sólo fin: error local; el contrato no admite un report incompleto.
- Ambos informados: report.from/to como fechas laborales sin conversión UTC; vista
  EFFECTIVE por defecto del contrato. Se valida orden y límite de 367 días.
- Inicio posterior al fin o rango inválido: no se envía ninguna extracción.

No se envían secuencias: siempre se solicita la cadena completa. El aviso previo
explica que las fechas limitan únicamente el reporte y que el ZIP puede incluir
terceros, teléfonos, ubicaciones y datos fuera del periodo. Se conserva el diseño
existente y se añaden sólo mensajes necesarios; sin tablas, gráficas o dictámenes.
La consulta MCP de Figma volvió a fallar por límite del plan; no se afirma revisión
visual nueva de 115:140/93:56. Hover/pressed/focus/disabled son locales al botón
azul existente y evitan el verde global. La redacción de alcance queda sujeta a
revisión de diseño, sin ocultar las restricciones del contrato.

Verificación acotada: pruebas frontend de fechas, permisos, descarga con nombre y
Blob intacto, rechazo de respuestas inesperadas, 401/403/500 y doble clic; build y
TypeScript. Pendiente prueba manual de guardado en Firefox/Chrome contra backend
real; no se ejecutó extracción sobre la base de la instalación. Se mantienen los
límites de memoria y riesgos operativos de EVIDENCE/CHECKPOINT_03, sin resolverlos
desde frontend ni declarar autorización de producción.


### Vista propia EMPLOYEE

Rutas `/employee` (estado actual y movimientos del día) y `/employee/history`
(historial propio), protegidas por EMPLOYEE y cambio obligatorio de contraseña.
HomePage redirige desde `/` después del login/cambio de contraseña. La precedencia
ADMIN se conserva para ADMIN+EMPLOYEE; esas cuentas pueden acceder explícitamente
a las rutas propias, sin agregar un selector de rol no definido en Figma.

Referencia MCP: `67:184` y pantalla móvil relacionada `71:2717`. Cabecera con
nombre real de sesión, menú de cuenta para conservar Cambiar contraseña, logout,
pestañas Estado actual/Historial, botón Actualizar, filtros de fechas y movimiento.
Se reutilizan SVG y fuentes locales (Inter en títulos, Poppins en controles según
Figma). Mobile First: márgenes de 17px, controles táctiles de al menos 44px, fechas
apiladas en móviles estrechos; desde 768px, estado e historial del día en columnas,
contenedor fluido al 100% sin ancho máximo para cabecera y ambas vistas.
El padding lateral compartido es 24/32/40/48px desde 768/1024/1280/1600px. Desde 1024px se amplía la columna de movimientos del día y se alinean
filtros y rango de fechas horizontalmente; los controles mantienen anchos
acotados. Las tarjetas vacías se ajustan al contenido sin alturas mínimas de móvil. No se reproduce la barra del sistema
operativo (hora/batería) del mockup; se respetan safe areas del dispositivo.

Integración real: `GET /api/auth/me` para sesión/nombre; `POST /api/auth/logout`
con CSRF y manejo de progreso/error/reintento. Se conservan `/api/auth/csrf`,
`/api/auth/login` y `/api/auth/change-password` del flujo existente. EMPLOYEE puro no consulta
`/api/employees`: sus GET (incluido detalle) sólo autorizan ADMIN/AUDITOR; filtrar
ese catálogo en el cliente no sería una consulta propia segura.

Estado actual consulta `GET /api/attendance/me/state` con la cookie de sesión para
EMPLOYEE; la consulta administrativa `GET /api/attendance/state` se conserva para
los flujos administrativos. La clave TanStack incluye el usuario y no se persiste
la respuesta personal. El employeeId y workDate devueltos alimentan
`GET /api/attendance/history/:employeeId/:workDate`, que devuelve original,
proyección efectiva e intervenciones. No se duplican `/days/:id` y `/movements`.
Incluso sin dayId se consulta history para detectar reconocimientos exclusivamente
administrativos; sólo ATTENDANCE_HISTORY_NOT_FOUND (404) sin jornada original se
interpreta como ausencia de historial. Los demás errores no se convierten en vacío.

WORKING/ON_PERMISSION/ON_MEAL/OUTSIDE usan la representación visual compartida. dayStatus
OPEN/COMPLETED/INCOMPLETE se explica por separado; sin jornada no se inventa salida
ni falta. Cuando dayStatus es COMPLETED o INCOMPLETE se muestra la variante de jornada
finalizada dentro de Estado actual: `COMPLETED` indica cierre confirmado y `INCOMPLETE`
indica cierre automático sin inventar una salida definitiva. Antes de mostrar acciones,
el frontend conserva la disponibilidad devuelta por el backend y oculta CHECK_OUT hasta
que serverTime alcance scheduledEndAt, salvo un periodo de horas extra activo.
Se muestran movimientos efectivos, motivos, justificaciones y procedencia;
los invalidados permanecen identificados. No se reconstruye el estado operativo
con correcciones ni se infiere el estado laboral desde movimientos disponibles.
Suspendidos consultan según autorización backend; INACTIVE y cuentas sin vínculo
muestran el error público. 401 conserva el manejo global de sesión expirada.

Actualizar vuelve a consultar el estado y después el historial; queda deshabilitado
mientras hay consultas y muestra «Actualizando…». No hay recarga de página. Las
consultas de detalle no se refrescan independientemente al recuperar foco. La hora
de última actualización indica la recepción de la consulta en el cliente, no una
marca de tiempo firmada del servidor.

ADMIN+EMPLOYEE conserva inicio administrativo y permisos existentes. Si abre la
ruta del trabajador, se resuelve únicamente el vínculo de session.user.id mediante
el servicio administrativo existente y se envía ese UUID a state, pues el backend
prioriza el alcance ADMIN y exige employeeId. No se aceptan identificadores desde
la URL ni se cambia el guard. EMPLOYEE puro nunca utiliza esa alternativa.

Limitación de zona horaria: state/history exponen workDate e instantes UTC, pero no
la zona IANA; sólo analítica administrativa la devuelve. No se consulta un endpoint
prohibido ni se asume America/Mexico_City o la zona del navegador. Temporalmente se
muestran horas explícitas «UTC», junto a la fecha laboral del backend. Para cumplir
la presentación en hora local de instalación hace falta exponer timezone en un
contrato permitido a EMPLOYEE (state, history o sesión). Esta integración queda
parcial en ese punto, pendiente de coordinación backend.

La pestaña Historial general tiene la integración de consulta descrita a continuación. No se agregan botones de checado web. Se
mantienen mobile-first, ancho desktop y navegación. El botón de Estado actual
explicita fondo azul en hover/pressed/disabled para no heredar el verde global.
Las lecturas Figma de `67:184` y guía `93:56` siguen bloqueadas por el límite MCP del
plan; se reutilizan los recursos y estilos implementados, sin afirmar una nueva
verificación visual de esa guía.

### Historial general del trabajador — consulta propia

`EmployeeHistoryPage.tsx` conserva `/employee/history`, el layout móvil y la
adaptación desktop. Reutiliza `getOwnAttendanceState` y, cuando la sesión tiene
rol `EMPLOYEE` (incluido un rol combinado), usa el endpoint personal sin recibir
`employeeId` desde navegación o filtros. El inicio administrativo de
`ADMIN+EMPLOYEE` se conserva en su ruta administrativa. El backend conserva la
restricción propia para EMPLOYEE y los errores de vínculo/acceso y sesión expirada.

Reutiliza `getAttendanceHistory`: `GET /api/attendance/history` con employeeId propio,
from/to opcionales y página de diez jornadas; después solicita únicamente los
`GET /api/attendance/history/:employeeId/:workDate` de esa página, con hasta tres
consultas concurrentes. No descarga el historial completo. Una falla de detalle
no publica un conjunto parcial. La consulta de estado/vínculo se comparte en caché
con Estado actual y no se repite al cambiar de página. Actualizar renueva primero
el vínculo/estado y después el historial, sin recargar la aplicación.

Las fechas se validan con attendanceHistoryQuerySchema y se envían como fechas
laborales, sin convertirlas a UTC; cada cambio reinicia la página. La agrupación
usa workDate incluso si effectiveAt corresponde a otra fecha UTC. Cada jornada se
presenta como una tarjeta compacta con movimientos efectivos, iconos y colores por
tipo; se omite el bloque técnico de métricas de comida y no se repite el horario
laboral. Se conservan motivo, justificación e invalidación cuando corresponde.
Una jornada sin movimientos puede ser un reconocimiento/justificación y no se
interpreta como falta. Hay estados de carga, error con reintento, historial vacío
y ausencia de coincidencias por fecha o movimiento.

La paginación compacta indica página actual/total de páginas de **jornadas**, nunca
un total de movimientos; se oculta con cero o una página. Conserva áreas táctiles
44px y colores institucionales, sin hover verde. El filtro por tipo de movimiento
usa CustomSelect. Como el contrato actual no admite `movementType`, al seleccionar
un tipo se consultan todas las páginas del rango (hasta 100 jornadas por solicitud)
y se filtra el conjunto completo en frontend; el filtro puede combinarse con las
fechas. Sin selección se conserva la paginación remota de diez jornadas.

Sigue pendiente exponer timezone a EMPLOYEE: las horas están explícitamente en
UTC, no en la zona del navegador ni una zona de instalación asumida. La consulta
Figma `71:2717` se utilizó como referencia visual; se reutilizan los SVG locales ya
existentes para los movimientos y no se añadieron recursos nuevos. Los periodos y
duraciones detalladas de horas extra no forman parte de `AttendanceHistoryDetail`;
se muestra el movimiento `OVERTIME_START`, pero el detalle oficial requiere un
endpoint/contrato adicional. No se modificó Estado actual, el backend,
contratos ni pantallas administrativas; no se ofrecen acciones para registrar o
modificar asistencia.

### Cambio de contraseña y edición de usuarios

`ChangePasswordPage.tsx` conserva el cambio obligatorio en `/change-password`.
El cambio voluntario en `/account/password`, para EMPLOYEE sin ADMIN, reutiliza
`EmployeeLayout`: hamburguesa, saludo centrado y logout, sin pestañas Estado
actual/Historial durante el formulario. No muestra logo grande ni «Seguridad»;
Cancelar vuelve a la vista de origen (o `/employee` como alternativa). El guard,
CSRF, validaciones y retorno por `/` tras guardar siguen vigentes. ADMIN+EMPLOYEE
conserva el flujo administrativo; AUDITOR no adopta el layout del trabajador.

El lápiz de Administración de usuarios abre «Editar usuario» en `UserEditor`, con
estilos reutilizados de `CreateUserModal.css` y ajustes en `EditUserModal.css`.
Muestra usuario de sólo lectura, nombre editable, selector de las cuatro
combinaciones de roles permitidas, interruptor de acceso y contraseña
temporal/definitiva informativa. Cancelar y Guardar cambios quedan al pie;
`PATCH /api/users/:id` actualiza la tabla y cierra sólo tras éxito. Ante error
permanece abierto, incluyendo restricciones del último ADMIN habilitado impuestas
por backend. No modifica estado laboral ni agrega campos de teléfono, horario o
zona: la distribución de esa gestión sigue pendiente de confirmación.

### Representación visual compartida de asistencia

`src/presentation/attendance.ts` centraliza etiquetas, iconos y colores de estados
operativos y movimientos para las dos tablas administrativas. Reutiliza los recursos
existentes de `assets/icons/States`: reloj, permiso y maletín tachado. Entrada y regreso
comparten reloj; los nodos de referencia sólo ilustran En jornada y Salida definitiva,
sin un recurso diferenciado para regreso. No se agregaron assets ni se modificaron
las pantallas del trabajador o auditor. Sin estado disponible se conserva el guion
sin icono. La paginación compacta, los estados vacíos y Plataforma mantienen lo
documentado en la sección del historial.

### Botones del dashboard — alcance y validación pendiente

`components/admin/DashboardButtons.css` centraliza estilos opt-in mediante
`dashboard-button` y variantes `--primary`, `--filter` y `--icon`. Sólo los botones
del dashboard adoptan estas clases. El verde provenía de `styles.css`, regla global
`button:hover { background: #104c2d; }`; no se modifica esa regla para evitar cambios
en otras pantallas. Las variantes locales tienen mayor especificidad.

Valores conservados del dashboard implementado:
- Actualizar: fondo `--admin-blue` (#4797E3), texto blanco, Poppins medium 12/18,
  ancho 235px, altura mínima 31px (44px móvil), radio 0, separación de icono 10px,
  padding 6px 18px. Default/hover/pressed conservan ese fondo azul; disabled .65.
- Tarjetas: superficie blanca, texto #4A90E2, hover #F1F8FF; selección/pressed azul
  con texto e icono blancos. Conservan sus dimensiones, radio y espaciados propios.
- Flechas: fondo transparente en default/hover/pressed, iconos originales; disabled
  .55. No heredan el relleno de un botón principal.
- Focus de teclado: contorno 2px `--admin-heading` (#30579F), separación 3px.

Referencia solicitada: Figma `93:56`. **No se pudo leer la guía: el MCP devolvió
límite de llamadas del plan Starter.** Los valores anteriores describen la
implementación existente conservada, no especificaciones verificadas de esa guía.
Queda pendiente confirmar los estados hover/pressed, variantes con degradado,
bordes y disabled contra el nodo. No se añadieron degradados ni colores nuevos por
suposición. La corrección elimina el hover verde sin cambiar lógica ni endpoints.

### Asistencia web personal — servicios y geolocalización provisionales

La capa de servicios separa la consulta personal, la geolocalización y el registro
de movimientos. `getOwnAttendanceState` usa `GET /api/attendance/me/state` para
cuentas `EMPLOYEE` y conserva `GET /api/attendance/state` para cuentas sólo
administrativas. La respuesta personal se valida con `personalStateSchema` e
incluye estado operativo y laboral, movimientos disponibles, comida, horario,
hora del servidor, próximo cambio y restricciones.

`registerOwnMovement` usa `POST /api/attendance/me/movements`, `webMovementSchema`,
CSRF y el encabezado `Idempotency-Key` UUID. La razón sólo se incluye cuando el
servicio la recibe; el contrato exige razón únicamente para `TEMPORARY_EXIT`.
Las respuestas 201 y 200 se validan con `webReceiptSchema`. No hay reintentos
automáticos. `createWebMovementAttempt` permite conservar exactamente la misma
clave y cuerpo para recuperar una respuesta perdida.

`getCurrentEmployeeLocation` solicita ubicación sólo al iniciar una acción, con
`maximumAge: 0`, alta precisión y validación de precisión positiva. No reutiliza
coordenadas, no almacena ubicación, no registra offline ni solicita ubicación en
segundo plano. La zona autorizada, la distancia y sus reglas son responsabilidad
exclusiva del backend.

Los hooks exponen estados de carga/error y, tras un registro exitoso, invalidan el
estado personal, el historial del día y las consultas de asistencia. Todavía no se
implementa PWA, service worker ni Web Push. La vista incluye botones provisionales
para todas las acciones autorizadas por `availableMovements`, un modal de motivo
para `TEMPORARY_EXIT`, confirmación únicamente después del `WebReceipt` y un
resumen de horario, comida, restricciones y próximo cambio. La consulta se
programa usando la diferencia entre `nextStateChangeAt` y `serverTime`.

La lectura solicitada del nodo Figma `200:352` no pudo realizarse porque el MCP
alcanzó el límite del plan Starter; por ello los estilos del botón reutilizan la
identidad visual existente y quedan pendientes de ajuste contra esa referencia.

### Horarios de comida — integración provisional; Web Push pendiente

El frontend integra provisionalmente la comida dentro de la configuración de
horarios existente, usando los contratos actuales y sin alterar el diseño general.
Con horario uniforme se capturan inicio y fin comunes; con horarios personalizados
se capturan por día. El resumen usa exclusivamente `POST /api/schedules/preview`.
La pantalla personal y sus botones quedan para el siguiente bloque visual; los
servicios web ya reconocen el estado `ON_MEAL` y los movimientos de comida.

La comida no se deduce del motivo de una salida temporal: se registra con
`MEAL_START` y `MEAL_END`, una vez por jornada, con ubicación y los mismos controles
de CSRF e idempotencia del checado web. Las duraciones son informativas y no son
nómina. El límite semanal ordinario excluye la comida y las reducciones
incompatibles deben mostrarse con el error estable del contrato.

Web Push está desactivado por defecto. La integración pendiente debe solicitar
permiso sólo tras una acción del usuario, registrar y revocar suscripciones propias,
respetar la cookie de navegador y procesar mensajes expirados mediante service
worker. Si el navegador no es compatible o no concede permiso, la asistencia web
debe seguir funcionando. No inventar temporizadores, avisos ni movimientos fuera
de los contratos publicados.

### Ampliación de edición ADMIN — cuenta e información laboral

Propuesta visual autorizada para implementación con los componentes existentes,
**pendiente de revisión de diseño**: el primer icono conserva Datos de cuenta y
agrega Información laboral para cuentas EMPLOYEE, incluidas ADMIN+EMPLOYEE. No se
alteran otros modales ni se incorpora el módulo de Configuración. La consulta de
la guía Figma `93:56` sigue bloqueada por límite MCP; no se afirma validación nueva.

La pestaña laboral usa campos, selectores, Poppins, colores y degradado del modal
actual, con secciones de guardado independiente y scroll responsive. No existe un
«guardar todo»: guardar identificación, teléfono, horario o cada autorización es
una operación separada. El éxito identifica sólo la operación confirmada; un error
no revierte operaciones anteriores y conserva el modal. Cierre y pestañas quedan
bloqueados durante escritura/actualización. Datos de cuenta mantiene su guardado
propio y cierre tras éxito; cambios laborales no guardan borradores de cuenta.

Integración: GET paginado /api/employees y GET /api/employees/:id; POST del perfil
con userId para cuentas sin vínculo; PUT /api/employees/:id/account para perfiles
sin cuenta; PATCH de employeeNumber/fullName, hireDate y socialSecurityNumber
(contratos 1–40/1–160, fecha local y NSS string de 11 dígitos). displayName
continúa independiente. Estado laboral se presenta informativo, sin mutación.
La fecha de contratación se muestra en alta, edición y detalle; el NSS sólo se
renderiza cuando el detalle autorizado lo incluye, que es la respuesta de ADMIN.
Se comprueba de nuevo el vínculo antes de crear y la elegibilidad antes de vincular;
no se vuelve a crear la cuenta. Se recargan consultas incluso tras error de escritura
para reconocer una confirmación cuya respuesta se hubiera perdido.

Teléfono: POST /api/employees/:id/phones y DELETE /phones/current, normalización y
unicidad del backend. Horarios y zonas: GET /api/schedules y /api/zones recorriendo
todas sus páginas; sólo versiones habilitadas son seleccionables. Sin catálogos se
muestra un aviso y no se crean entradas desde aquí. Asignación/retiro de horario por
POST/DELETE /api/employees/:id/schedule, GET /schedule/history para presentar
vigencias; la fecha devuelta por backend se muestra sin afirmar efecto inmediato.
Zonas por POST /api/employees/:id/zones y DELETE /zones/:zoneId. Se invalidan
consultas de empleados, usuarios/asistencia e historial relacionadas.

Limitaciones: la verificación previa de perfil sin cuenta no es un bloqueo
transaccional. PUT account permite reasignación en backend; para garantizar que dos
administradores concurrentes no sobrescriban un vínculo se requiere condición
atómica/versión esperada en backend. Los campos no incorporan un control de revisión
para edición concurrente. Tampoco hay transacción conjunta de todas las secciones.
La consulta de historia de horario muestra las últimas tres asignaciones, con fecha
de vigencia y nombre actual del catálogo; no es un visor histórico completo.
Esta ampliación cubre ahora teléfono y asignaciones dentro del modal: las menciones
anteriores a su ubicación pendiente quedan superadas sólo para este alcance; la
creación/versionado de catálogos y settings sigue pendiente.

Comprobaciones de esta ampliación: compilación TypeScript/build frontend y 26 pruebas
focalizadas de EmployeeInformation/UserManagementPage aprobadas; lint de archivos
afectados y diff revisados. No se probaron escrituras contra la base real ni se
certifica una revisión visual de navegador/Figma. Vite advierte tamaño del bundle
y anotaciones de Zod, sin impedir la compilación.


### Registro de usuario — teléfono de contacto

Backend confirmó que el número de teléfono del trabajador se conserva como dato de
contacto, puede almacenarse y editarse, y no depende de WhatsApp. Por ello no se
eliminan los campos del alta y edición, los servicios de teléfonos, sus endpoints,
sus validaciones ni el historial de teléfonos. La cuenta EMPLOYEE se vincula para
el checado web mediante su cuenta/perfil, no mediante la existencia de un teléfono.

`CreateUserModal.tsx` mantiene `roles.includes('EMPLOYEE')` para mostrar número de
empleado y, debajo, teléfono de contacto en EMPLOYEE y ADMIN+EMPLOYEE. ADMIN/AUDITOR
sin EMPLOYEE no muestran ni envían teléfono. Se reutilizan campos, estilos y scroll
responsive del modal; no se agregan horarios, zonas ni un selector nuevo de países.
La etiqueta es **Teléfono de contacto** y el campo internacional comienza con +52
editable. En el alta, vacío o sólo +52 significa omitir el dato cuando el contrato
actual lo permite; puede completarse después desde Editar usuario → Información
laboral. El frontend conserva la obligatoriedad u opcionalidad definida por los
contratos actuales y no inventa una regla adicional. El teléfono no habilita,
bloquea ni determina el mecanismo de registro de asistencia web.

Flujo: POST /api/users → POST /api/employees con UUID real de cuenta → POST
/api/employees/:id/phones con UUID real de perfil, sólo si se ingresó teléfono.
Se reutiliza `setEmployeePhone` del servicio de edición. Antes de crear se eliminan
espacios, paréntesis y guiones de presentación y se valida el formato E.164 mediante
`employeePhoneVersionSchema.shape.phoneE164` del contrato compartido. Backend sigue
siendo autoridad de validez telefónica, normalización y unicidad. No se almacena el
número en la cuenta ni en almacenamiento persistente del navegador.

Si falla el teléfono, la cuenta y perfil permanecen; el modal bloquea sus campos,
explica qué paso falló y permite corregir/reintentar sólo el teléfono. Antes de
reintentarlo consulta GET /api/employees/:id y evita repetir el POST si el número
ya coincide, contemplando respuesta perdida. Vaciar el campo permite Finalizar sin
teléfono: no elimina uno que pudiera haberse confirmado. Cerrar conserva las
entidades y permite continuar desde edición; no hay compensaciones destructivas.
La recuperación existente del alta laboral mantiene la consulta del vínculo antes
de crear perfiles. Consultas users/employees se invalidan tras éxito o fallo.

Comprobaciones: 26 pruebas focalizadas de UserManagementPage aprobadas (incluyen
visibilidad por roles, formato inválido previo a escrituras, fallo de teléfono y
recuperación sin duplicar entidades), TypeScript/build y lint de archivos afectados.
No hubo escrituras contra la API real. Persisten las advertencias no bloqueantes de
Vite/Zod y la verificación visual pendiente de la guía Figma por límite MCP.


### Administración de usuarios — eliminación del pie técnico

Se retiraron el botón Actualizar, el texto técnico inferior y las reglas CSS del
pie (incluido su margen). El botón ejecutaba refetch de users, employees/list y,
con perfiles vinculados, users/attendance. Se conservan servicios, invalidaciones
de registro/edición/estado laboral y polling de asistencia cada 60 segundos,
habilitado al resolver perfiles vinculados. No se añade polling de cuentas o
catálogos: éstos se actualizan por sus consultas e invalidaciones existentes.
El polling no es push ni se garantiza con la pestaña del navegador en segundo plano.

Se mantienen aria-busy, carga, errores y filtros protegidos ante datos incompletos.
Cada error ofrece Reintentar para su consulta, sin recargar las demás innecesariamente.
La explicación retirada queda aquí: Número/fullName proceden del trabajador; sin
vínculo se presenta el nombre de cuenta y número neutro. Estado representa asistencia
operativa, no habilitación ni estado laboral. Una prueba con temporizador verifica
la segunda consulta a los 60 segundos y el cambio visible WORKING → ON_PERMISSION.


### Configuración ADMIN — Horarios laborales (diseño provisional)

Ruta /admin/settings exclusiva ADMIN (incluido ADMIN+EMPLOYEE), con guard de sesión,
cambio obligatorio y roles existente. Reutiliza header/sidebar; Configuración pasa
a ser enlace activo. Tres pestañas independientes: Horarios laborales funcional;
Zonas autorizadas y Configuración general sólo mensajes de integración pendiente,
sin llamadas a sus APIs ni datos simulados. No implica permiso AUDITOR para esta UI,
aunque el backend sí permita a ese rol leer horarios.

**Diseño provisional**, autorizado para avanzar y sujeto a cambios cuando la
diseñadora entregue Figma definitivo. Usa Poppins, tablas/campos/modales existentes,
botones institucionales con estados locales (sin hover verde), desktop-first y
filas adaptadas a móvil. El MCP de la guía 93:56 sigue bloqueado por límite; no se
afirma verificación visual nueva. API (`api/schedules.ts`), consultas/mutaciones
(`useSchedules.ts`), borrador/validación (`scheduleForm.ts`) y componentes se separan
para poder cambiar distribución sin cambiar reglas ni servicios.

Operaciones conectadas:
- GET /api/schedules?page=&pageSize=10: listado paginado remoto, nombre, estado,
  siete días/horas, versión y vigencia actuales; carga, vacío, errores y reintento.
- POST /api/schedules: nombre obligatorio 1–120 caracteres y siete días distintos
  (1 lunes a 7 domingo). Día laboral requiere HH:mm y salida posterior a entrada;
  día no laboral envía horas null. La comida es opcional, pero si se inicia debe
  incluir también fin, quedar estrictamente dentro de la jornada y conservar null
  en días no laborales. No hay cruce de medianoche ni segundo intervalo. El
  borrador inicial no inventa horas; el contrato permite siete días no laborales.
- GET /api/schedules/:id/versions: versiones históricas y programadas, visibles en
  detalle; edición parte de la última registrada, no oculta la futura.
- GET /api/schedules/:id/employees?page=1&pageSize=1: muestra total de trabajadores
  con asignación vigente, no un total calculado desde la primera página ni futuras.
- POST /api/schedules/preview: resumen semanal sin guardar, sólo ADMIN y con CSRF;
  la UI muestra los días laborables y de descanso, horas brutas, comida, horas
  ordinarias, límite vigente y el indicador de exceso devueltos por backend. Las
  duraciones se presentan en horas y minutos; no se recalculan en frontend.
- POST /api/schedules/:id/versions: cambios de nombre/días, comida y enabled. El interruptor
  habilita/deshabilita mediante nueva versión, incluida reactivación. No se usa
  DELETE: no existe eliminación. /:id/deactivate también existe en backend, pero
  la UI usa enabled en versions para guardar conjuntamente los campos del formulario.

Vigencias controladas por backend: creación desde hoy, modificaciones desde mañana,
según zona de instalación. Se muestra effectiveFromDate textual sin conversión UTC.
No se ofrece elegir vigencia ni sobrescribir historia. Una versión por fecha está
protegida por unicidad; una segunda modificación para la misma fecha puede devolver
409 SCHEDULE_VERSION_CONFLICT. Se conserva modal y mensaje; no se reintenta ni se
borra automáticamente. No hay endpoint para cancelar/reemplazar una versión futura.
Una respuesta de creación perdida requiere revisar el listado antes de reintentar:
no existe clave de idempotencia pública para el alta.

Editar/deshabilitar está permitido por el servicio aun con trabajadores asignados;
no se inventa un bloqueo por conteo. El cambio no retira asignaciones ni reescribe
jornadas históricas. La tabla sigue mostrando versión vigente hasta la fecha de la
programada; el éxito identifica número de versión, estado y fecha devueltos.

Se comparte el prefijo ['employee-management','schedules'] con el selector de
usuarios; listSchedules conserva lectura completa paginada, delegando al mismo
servicio de página. Guardados invalidan catálogo, páginas, versiones, empleados y
estado de usuarios. No se rediseña edición laboral ni se altera su asignación.

**Coordinación backend:** AttendanceService.schedule y
ScheduleService.getForEmployeeDate filtran enabled antes de elegir la última versión;
EmployeeService.get tiene una selección similar. Con una versión reciente desactivada
pueden seleccionar una versión habilitada anterior. Hallazgo de lectura de código,
no reproducido en base real. Revisar selección de última versión y después enabled;
frontend no puede garantizar que desactivar bloquee nuevas checadas. No se modifica
backend ni se aplican reglas compensatorias desde UI. El selector de catálogo sí
recibe currentVersion deshabilitada y la excluye como ya hacía.

Pendiente: pruebas manuales de vigencia/cambio de día con instalación real, diseño
final y creación de zonas/settings. No se ejecutan migraciones ni escrituras reales
en esta tarea. Comprobaciones acotadas de validación, alta, conflictos, paginación,
invalidación de catálogo y navegación; no se ejecuta la suite completa.

### Configuración ADMIN — Zonas autorizadas (diseño provisional)

La pestaña Zonas autorizadas de `/admin/settings` quedó conectada reutilizando la
tabla, paginación, botones y modal de Horarios. El diseño es provisional y queda
sujeto a la propuesta definitiva de Figma; no se incorporan mapas ni servicios
externos de geolocalización.

Operaciones conectadas:
- `GET /api/zones?page=&pageSize=`: listado remoto paginado con nombre, latitud,
  longitud, radio en metros, estado y versión de `currentVersion`. Se conservan
  estados de carga, vacío, error y reintento.
- `POST /api/zones`: alta de una zona circular con nombre (1–120), descripción
  opcional (máximo 500), latitud y longitud decimales, y radio positivo en metros.
- `GET /api/zones/:id/versions`: consulta el historial antes de editar una zona.
- `POST /api/zones/:id/versions`: cada edición, habilitación o deshabilitación crea
  una nueva versión; las versiones históricas no se sobrescriben. No existe DELETE
  de zona en el contrato y no se inventa una operación equivalente.

Las coordenadas se validan con el contrato compartido: latitud entre -90 y 90,
longitud entre -180 y 180 y decimales normalizados; el radio sólo exige ser mayor
que cero porque el backend no publica un máximo. El backend fija la vigencia de la
nueva versión (inmediata según la instalación) y devuelve `effectiveFrom`; la UI
muestra esa marca en UTC, sin inventar una fecha local ni permitir seleccionar una
vigencia. Los conflictos de versión mantienen el modal abierto y muestran el error.

Los guardados invalidan `['employee-management','zones']`, empleados y asistencia
de usuarios. El selector de zonas del modal de edición reutiliza el servicio
`getZonesPage` paginado, por lo que las zonas nuevas aparecen tras la invalidación;
las zonas deshabilitadas siguen siendo visibles en el catálogo, pero no elegibles.
La asignación y retiro de zonas a trabajadores continúan en el modal existente y
usan `POST/DELETE /api/employees/:id/zones`; esta pestaña no crea asignaciones.

Limitaciones y coordinación: el backend no expone un endpoint de empleados
asignados a una zona ni una operación de eliminación. La selección de zonas
autorizadas del empleado debe revisarse porque algunos servicios filtran
`enabled` antes de elegir la última versión; una versión deshabilitada podría
dejar visible una versión activa anterior. Es un hallazgo de código backend, no se
compensa en el frontend. Sigue pendiente el diseño definitivo, pruebas con la zona
horaria real y la confirmación de reglas de vigencia por parte del equipo.

### Configuración ADMIN — Configuración general (distribución provisional)

La pestaña Configuración general de `/admin/settings` consulta y modifica únicamente
los parámetros publicados por el contrato de settings. Su distribución en tarjetas
es provisional, reutiliza los campos y botones existentes y queda sujeta al diseño
definitivo de Figma. No expone secretos de WhatsApp, credenciales Meta, claves
criptográficas ni variables del servidor.

Consultas y mutaciones:
- `GET /api/settings/current`: configuración vigente para ADMIN/AUDITOR. La UI de
  esta pestaña es exclusiva ADMIN.
- `GET /api/settings/programmed`: versiones futuras, sólo lectura, para informar
  fechas de aplicación.
- `POST /api/settings/initialize`: sólo se muestra si workforce es nulo. Usa CSRF
  y se ejecuta una sola vez; no se envían valores predeterminados desde el frontend.
- `POST /api/settings/workforce`: guarda las tolerancias laborales, el límite
  opcional `weeklyOrdinaryLimitMinutes` (1 a 10,080), `mealReturnToleranceMinutes`
  (0 a 1,440) y los recordatorios publicados por el contrato:
  `mealStartReminderEnabled`, `mealReturnReminderEnabled`,
  `checkOutReminderEnabled`, `mealReturnReminderMinutes` y
  `checkOutReminderMinutes` (anticipaciones de 1 a 60 minutos). El límite se
  captura en horas y minutos y se convierte a minutos antes del envío.

Los formularios se guardan por separado para no ocultar un fallo parcial. Las
mutaciones usan autenticación y CSRF, evitan envíos simultáneos, conservan la vista
abierta ante errores y actualizan las consultas de settings, empleados y estados de
usuarios mediante TanStack Query. No se editan identificadores, hashes, versiones,
actor ni marcas de registro.

Vigencia: las versiones laborales posteriores se programan para el siguiente día
local de la instalación y la respuesta incluye `effectiveFromDate`. La UI no permite elegir fechas ni sobrescribe
historial, y muestra las configuraciones futuras en modo informativo. La zona IANA
de la instalación se utiliza internamente por el backend, pero no existe un campo
ni endpoint público para consultarla o editarla desde esta pantalla. La UI no
inventa reglas fuera de los nombres y rangos publicados por el contrato.

La edición del límite semanal presenta los valores en horas y minutos. Si el
backend responde `409 WEEKLY_ORDINARY_LIMIT_EXCEEDED`, la UI muestra los nombres
de los horarios incompatibles cuando vienen en `details` y no modifica esos
horarios automáticamente. Las mutaciones invalidan también las consultas de
horarios para refrescar sus resúmenes oficiales.

Las reglas de recordatorio sólo configuran la política administrativa; esta
pantalla no crea suscripciones, no solicita permisos del navegador y no implementa
Web Push ni service worker.

Pendientes: confirmar con diseño la distribución final y coordinar con backend si se
requiere administrar la zona horaria o nuevos parámetros. La pantalla no integra
`GET /api/settings/history` porque no hay una interacción aprobada para editar el
historial; las versiones futuras necesarias para informar vigencia sí se consultan.

### Correcciones administrativas de asistencia — fase 8 (diseño provisional)

La pantalla `/admin/attendance` incorpora la acción provisional **Gestionar
asistencia**. El administrador puede elegir trabajador y fecha desde el modal, sin
depender de que exista una fila en la tabla. La distribución reutiliza estilos de
formularios y botones existentes y queda sujeta al diseño definitivo de Figma.

Cliente conectado (`apps/frontend/src/api/corrections.ts`):
- `GET /api/attendance/history/:employeeId/:workDate` para consultar la jornada
  original, la proyección efectiva y las intervenciones. Un 404 específico se trata
  como fecha sin historial para permitir que el backend decida si una intervención
  de jornada es válida.
- `POST /api/attendance/interventions/justify` para justificar jornada o movimiento.
- `POST /api/attendance/interventions/complete` para completar con uno o más
  movimientos administrativos.
- `POST /api/attendance/interventions/correct` para cambiar tipo, hora o motivo de
  un movimiento existente.
- `POST /api/attendance/interventions/invalidate` para invalidar jornada o
  movimiento.

Todos los cuerpos se validan con los contratos compartidos, incluyen `employeeId`,
`workDate`, motivo y `expectedRevision`. La UI exige movimiento cuando el alcance
es `MOVEMENT`, exige al menos un cambio en CORRECT y solicita fecha/hora para cada
movimiento de COMPLETE. Las salidas temporales administrativas mantienen la
validación del contrato. Las operaciones requieren ADMIN y CSRF en el backend; el
frontend no habilita controles equivalentes para EMPLOYEE o AUDITOR.

El modal muestra por separado la revisión efectiva, movimientos originales o
administrativos, invalidaciones y motivos devueltos. Nunca modifica registros
originales ni reconstruye evidencia. Antes de cada mutación solicita confirmación y
previene envíos duplicados. Una respuesta
`ATTENDANCE_INTERVENTION_REVISION_CONFLICT` (409) conserva el modal, recarga el
detalle y exige revisar la nueva revisión antes de intentar otra intervención; no
se reenvía automáticamente. Una jornada OPEN se informa como no intervenible y el
backend sigue siendo la autoridad final para todas las restricciones.

Después de una operación exitosa se invalidan las consultas de historial
administrativo, estado e historial del trabajador, dashboard, calendario/estado de
usuarios y estadísticas relacionadas. El detalle se vuelve a consultar desde el
servidor. Las entradas datetime-local se convierten a instantes ISO del navegador;
el contrato actual no expone en este modal la zona horaria de la instalación, por
lo que queda pendiente coordinar una presentación local explícita.

### Correcciones administrativas de asistencia — bloque 9

La integración conserva los cuatro endpoints vigentes y sus permisos: las
operaciones `JUSTIFY`, `COMPLETE`, `CORRECT` e `INVALIDATE` se envían con el
motivo obligatorio, `expectedRevision` y CSRF; el backend limita estas
mutaciones al rol `ADMIN`. El modal mantiene separados el registro original, la
proyección efectiva y las intervenciones, y ahora identifica la acción, la
revisión y el `actorUserId` responsable que devuelve el contrato.

El contrato actual sí permite administrar movimientos `MEAL_START` y `MEAL_END`
mediante `COMPLETE` y `CORRECT`; el frontend los presenta usando el catálogo
compartido de movimientos. Las comidas original y efectiva se muestran desde el
detalle del backend, incluyendo sus tiempos e incidencias reportadas, sin
recalcularlos ni modificar evidencia original. Las intervenciones administrativas
no reciben coordenadas inventadas: su evidencia original continúa siendo nula.

El backend deriva las incidencias `MEAL_NOT_TAKEN`, `MEAL_RETURN_LATE`,
`MEAL_RETURN_MISSING` y `MEAL_PARTIAL_OVERLAP` a partir de la proyección; no
existe un contrato vigente para editar una incidencia directamente, por lo que
esa función queda pendiente y no se simula en frontend. La interfaz tampoco
expone una edición de múltiples movimientos en `COMPLETE`; aunque el contrato
acepta una lista, la pantalla provisional conserva un solo movimiento por
intervención hasta contar con el diseño y flujo administrativo aprobados.

Los conflictos `ATTENDANCE_INTERVENTION_REVISION_CONFLICT` recargan el detalle,
limpian el movimiento seleccionado y exigen revisar la nueva revisión antes de
reenviar. Tras una intervención exitosa se invalidan las consultas de historiales,
detalles, dashboard, reportes y estadísticas relacionadas.

Pendiente: diseño definitivo de correcciones, edición administrativa de
incidencias de comida cuando exista contrato, edición de múltiples movimientos
en `COMPLETE`, soporte visual específico para todos los conflictos de negocio y
una interfaz para navegar el historial completo de intervenciones. Esta
integración no modifica backend, contratos, asistencia web, geolocalización,
PWA, service worker ni Web Push.

### Reportes administrativos — integración provisional

La ruta protegida `/admin/reports` está disponible para `ADMIN` y reutiliza el
header, sidebar, tablas, botones y catálogos existentes. La distribución es
provisional y deberá revisarse cuando se entregue el diseño definitivo de
Configuración/Reportes.

`apps/frontend/src/api/reports.ts` consume:

- `GET /api/analytics/reports/:type`, que devuelve filas paginadas con
  `reportRowSchema`, `timezone`, `view`, `from`/`to` y metadatos de paginación.
- `GET /api/analytics/reports/:type/export?format=pdf|xlsx`, que devuelve el
  archivo binario generado por el backend. El cliente conserva el nombre de
  `Content-Disposition`, valida el tipo MIME y no reconstruye el contenido.

La pantalla `apps/frontend/src/pages/ReportsPage.tsx` permite los cinco reportes
del contrato: `ATTENDANCE`, `PUNCTUALITY`, `TEMPORARY_EXITS`, `INCIDENTS` e
`INTERVENTIONS`. Solicita fecha inicial y final (obligatorias por
`reportFiltersSchema`), trabajador, horario, zona, estado laboral, estado de
jornada, clasificación, intervención y vista original/efectiva. Los valores se
validan con los contratos compartidos; la paginación conserva el total de filas
del reporte y no lo presenta como total de movimientos de otra consulta.

Los catálogos de trabajadores, horarios y zonas se cargan mediante los servicios
existentes. Las correcciones administrativas invalidan la clave `admin-reports`
para que una consulta posterior refleje la información efectiva actualizada. Los
estados de carga, error, ausencia de resultados y descarga en curso permanecen
separados; una exportación no se habilita sin una consulta exitosa y no se
duplican solicitudes mientras está pendiente.

Las etiquetas de movimiento, estado laboral, estado de jornada, categoría y
procedencia se presentan en español usando la presentación compartida; por ello
`MEAL_START` y `MEAL_END` quedan reconocibles si una fila compatible los entrega.
El backend actual no incluye esos movimientos en todos los tipos de reporte ni
expone incidencias de comida, tiempos de comida, límites semanales u horas netas
en `reportRowSchema`, así que no se agregan columnas ni filas sintéticas. La
exportación mantiene exactamente los filtros efectivos de la consulta JSON y
continúa delegando el contenido y estructura del PDF/XLSX al servidor.

Limitaciones actuales: el backend construye los cinco reportes desde su dataset y
sus filtros, pero no existe todavía una especificación visual definitiva ni un
resumen global de actividad reciente independiente de estos reportes. La pantalla
no calcula métricas adicionales, no modifica filas originales y no sustituye la
extracción de evidencia del auditor (`POST /api/evidence/exports`).

### Historial laboral en edición de usuarios — diseño provisional

La pestaña **Información laboral** del modal de edición muestra una sección
desplegable **Historial laboral** únicamente cuando la cuenta tiene un trabajador
vinculado. Los apartados son de sólo lectura y cargan sus datos al abrirse para no
consultar historiales que el administrador todavía no está visualizando.

Consultas conectadas en `apps/frontend/src/api/employeeManagement.ts`:

- `GET /api/employees/:id/status`: estados laborales, estado anterior, motivo,
  vigencia y responsable.
- `GET /api/employees/:id/phones`: vinculaciones y desvinculaciones del teléfono
  E.164, con sus fechas de vigencia.
- `GET /api/employees/:id/schedule/history`: asignaciones y retiros de horarios,
  con fecha de vigencia; el nombre se resuelve con el catálogo existente.
- `GET /api/employees/:id/zones/history`: autorizaciones y retiros de zonas; el
  nombre se resuelve con el catálogo existente.
- `GET /api/employees/:id/configurations`: instantánea de la configuración laboral
  en el momento solicitado (estado, teléfono, horario y zonas).

La UI conserva estados de carga, ausencia de registros, errores y reintento. Las
mutaciones laborales invalidan también estas claves de historial mediante
TanStack Query. No se permite modificar ni eliminar registros históricos desde el
modal.

Limitación del contrato actual: `configurations` no devuelve una colección de
versiones anteriores o programadas, sino una única instantánea con `at`; por ello
no se presentan falsos estados “anterior” o “programado”. Para mostrar una línea
histórica completa se necesitaría un endpoint o contrato versionado adicional.
La distribución y los textos son provisionales y quedan sujetos al diseño
definitivo de Figma. Se conservan las integraciones actuales de teléfonos y
WhatsApp.

### Horarios laborales: detalle, asignaciones y desactivación

La pestaña provisional **Horarios laborales** ahora consulta el detalle actualizado
al abrir la edición mediante `GET /api/schedules/:id`, además de conservar la
consulta de versiones `GET /api/schedules/:id/versions`. El detalle vigente del
servidor es la fuente usada para inicializar el formulario; las versiones siguen
siendo sólo lectura en el apartado correspondiente.

El apartado desplegable **Trabajadores asignados** carga bajo demanda
`GET /api/schedules/:id/employees?page=&pageSize=` y muestra número de empleado y
nombre completo. Conserva la paginación del contrato y separa carga, error, vacío
y reintento. El catálogo se invalida después de crear una versión o desactivar el
horario, por lo que las asignaciones disponibles en Administración de usuarios se
actualizan en la siguiente consulta.

La desactivación utiliza `POST /api/schedules/:id/deactivate` con CSRF y una
confirmación explícita. El backend implementa esa operación creando una nueva
versión deshabilitada que conserva el contenido de la versión vigente; no elimina
el horario ni modifica versiones históricas. La edición normal continúa usando
`POST /api/schedules/:id/versions` para crear versiones futuras. Por ello el
frontend usa el endpoint dedicado sólo al pasar de habilitado a deshabilitado y no
duplica ambas operaciones.

La presentación sigue siendo provisional, reutiliza los componentes de
Configuración y permanece sujeta al diseño definitivo de Figma. No incluye
horarios de comida ni cambios de la PWA.

### Zonas autorizadas: detalle y desactivación

La pestaña provisional **Zonas autorizadas** consulta el detalle vigente al
abrir una zona mediante `GET /api/zones/:id` y conserva la consulta de versiones
`GET /api/zones/:id/versions`. El detalle del servidor es la fuente para mostrar
nombre, descripción, coordenadas, radio, estado y vigencia; el historial no se
edita ni se elimina desde la interfaz.

La desactivación solicita confirmación y utiliza `POST /api/zones/:id/deactivate`
con CSRF. El backend implementa esta operación creando una nueva versión
deshabilitada a partir de la versión vigente, por lo que conserva el historial y
no elimina físicamente la zona. El frontend reserva el endpoint dedicado para
la transición habilitada → deshabilitada; las ediciones normales y la
rehabilitación continúan usando `POST /api/zones/:id/versions`. No se ejecutan
ambas operaciones para una misma acción.

Después de guardar o desactivar se invalidan el listado, el detalle y las
versiones de la zona, además de los catálogos y configuraciones laborales que
pueden mostrar zonas asignables en Administración de usuarios. Los errores de
validación, permisos, CSRF y conflictos se mantienen en el modal para permitir
reintentar sin descartar los datos. Las coordenadas y el radio se validan con el
contrato existente; no se incorporan mapas ni geolocalización.

La distribución visual y los controles son provisionales, reutilizan los
componentes de Configuración y quedan sujetos a la propuesta definitiva de
Figma. La asignación de zonas a trabajadores y las reglas de vigencia siguen
siendo responsabilidad del backend.

### Historial de configuración general

La pestaña provisional **Configuración general** incorpora el apartado
desplegable **Historial de configuración**. El historial se carga bajo demanda
al abrirlo mediante `GET /api/settings/history`, protegido para ADMIN y AUDITOR;
no se realiza la consulta mientras permanece cerrado.

El contrato devuelve dos colecciones sin paginación: versiones de asistencia y
tolerancias (`workforce`) y una colección legacy de WhatsApp (`whatsapp`) que ya
no se presenta ni se modifica desde el frontend. Cada versión laboral incluye
identificador, número, parámetros, fecha de registro, vigencia, `actorId` cuando
está disponible y hash de contenido. La interfaz permite abrir cada versión
laboral para consultar sus datos, pero no editarla, eliminarla ni restaurarla.
El estado se determina comparando las versiones con
`/api/settings/current` y `/api/settings/programmed`: **Vigente**, **Anterior** o
**Programada**.

Las mutaciones existentes invalidan la clave de configuración completa y las
consultas de horarios, por lo que el historial se actualiza después de guardar
cambios o inicializar la instalación. El endpoint no ofrece paginación ni un nombre de responsable, sólo
`actorId`; por ello no se muestran datos adicionales ni se inventa una
identidad. La distribución visual es provisional y conserva el historial laboral
sin convertir la colección legacy en una configuración activa.

### Historial de extracciones del auditor

El panel provisional del auditor incorpora un apartado desplegable de historial.
Al abrirlo consulta `GET /api/evidence/exports?page=&pageSize=` con la sesión
AUDITOR. El contrato devuelve resultados paginados con identificador, `auditorId`,
fecha de creación, filtros solicitados, alcance efectivo, estado `GENERATED` o
`FAILED` y `packageHash` cuando existe.

La UI muestra esos campos en modo sólo lectura, deriva el periodo desde
`filters.report` cuando fue solicitado y distingue la ausencia de periodo como
todo el historial disponible. Los detalles se expanden localmente; no se
agregan descargas para extracciones anteriores porque el backend no conserva el
ZIP ni ofrece un endpoint de recuperación. La paginación usa el total entregado
por el servidor y las nuevas extracciones invalidan el historial activo.

El flujo actual de generación y descarga continúa usando únicamente
`POST /api/evidence/exports` y no reconstruye ni modifica el paquete, sus hashes,
firmas o manifiestos. El apartado y sus estilos son provisionales, sujetos a la
revisión definitiva de Figma.

### Dashboard ADMIN: estadísticas adicionales

El dashboard conserva su distribución original y ahora muestra un bloque
provisional **Estadísticas adicionales**. `getUserAttendance` reutiliza la
respuesta de `GET /api/analytics/dashboard/operational` junto con todas las
páginas de `GET /api/analytics/calendar`; de allí se muestran estados laborales,
trabajadores en jornada, permisos, cierres automáticos, incidencias y jornadas
esperadas sin registro.

`GET /api/analytics/dashboard/statistics?from=&to=&view=ORIGINAL` continúa
proporcionando las tarjetas principales de entradas y salidas y ahora también
se representan sus métricas contractuales adicionales: jornadas con/sin
registro, completas, incompletas y justificadas; puntualidad; salidas
temporales; duraciones conocidas e intervenciones por acción. Los valores nulos
(por ejemplo, porcentajes sin denominador) se muestran como desconocidos y no
como cero. Las duraciones se muestran en minutos, tal como define el contrato.

El dashboard operativo también entrega `working`, `onPermission` y `onMeal`; los
dos últimos se muestran en el resumen y `ON_MEAL` tiene filtro propio en la lista
de colaboradores. El calendario se consulta completo, página por página, antes
de aplicar filtros locales, por lo que una página aislada no se usa para contar
indicadores globales. El contrato actual no expone agregados de tiempo de comida,
permisos, horas netas, límites semanales ni incidencias específicas de comida en
`dashboardStatistics`; la interfaz no los reconstruye ni los presenta como si
existieran.

El calendario sigue siendo la fuente de la lista de colaboradores y no se usa
para fabricar una actividad reciente global. Esa sección permanece pendiente
porque el backend todavía no ofrece un endpoint de movimientos recientes
agrupados, ordenados y paginados con su procedencia. Las métricas adicionales y
su agrupación visual son provisionales y quedan sujetas a la revisión definitiva
de Figma.

### Cierre de integración frontend-backend — fase 8

Se completaron los tres ajustes finales de interfaz identificados en la auditoría:

- **Zonas autorizadas:** `ZoneModal` muestra el historial de `GET /api/zones/:id/versions` en un apartado desplegable de sólo lectura. Cada versión expone coordenadas, radio, estado, vigencia y registro; se etiqueta como **Vigente**, **Anterior** o **Programada** según la versión efectiva y su fecha `effectiveFrom`.
- **Historial y estado del trabajador:** se verificó que los contratos propios del trabajador no incluyen la zona horaria y que `GET /api/analytics/dashboard/operational` sólo permite ADMIN y AUDITOR. Por ello no se realiza una consulta no autorizada desde EMPLOYEE: las horas permanecen explícitamente en UTC y `workDate` continúa siendo la fecha laboral del backend, sin usar la zona del dispositivo. Se requiere un campo o endpoint autorizado para resolver la hora local de instalación.
- **Dashboard:** `dashboardStatistics.series` se representa dentro de **Estadísticas adicionales** mediante una gráfica CSS sencilla, con los valores contractuales de jornadas esperadas, con/sin registro, completas, incompletas, entradas puntuales y tardías. No se calculan métricas nuevas.

Para el porcentaje de integración se cuentan únicamente capacidades del backend que requieren una interfaz y que pueden ejecutarse desde una pantalla. Se excluyen endpoints técnicos, redundantes, internos, webhooks y los futuros requerimientos de PWA. Con el criterio de la auditoría (64 capacidades de UI), 63 están conectadas y una (zona horaria para EMPLOYEE) está bloqueada por permisos/contrato: **98.4% de cobertura frontend**, o **100% de las capacidades que el backend expone actualmente a la interfaz**. Este porcentaje describe cobertura de conexión, no sustituye la validación funcional en navegador.

Persisten limitaciones del backend, como la ausencia de una consulta global de actividad reciente, la imposibilidad de volver a descargar paquetes de evidencia ya generados y la falta de zona horaria autorizada en los contratos del trabajador. No quedan conexiones adicionales que puedan completarse exclusivamente desde frontend sin un endpoint o contrato adicional. Los apartados de estadísticas adicionales, historial de zonas, historial laboral, configuración, reportes y extracciones conservan una distribución provisional pendiente de la propuesta definitiva de Figma.

### Dashboard ADMIN — bloque 18

Se retiró de la interfaz el bloque visual **Actividad reciente**; no se eliminaron
registros, historiales ni servicios de auditoría. Los totales de entradas y salidas
definitivas del día ahora se muestran en el encabezado, junto al botón **Actualizar**.

Los indicadores laborales se presentan en un carrusel manual, sin dependencias nuevas,
con páginas de estados laborales, jornadas y movimientos, y puntualidad y salidas.
Se conserva una página de horas extraordinarias únicamente cuando la respuesta real
del backend incluye las métricas correspondientes en `metrics`; actualmente los
contratos no exponen un bloque nombrado de indicadores de horas extra. Las claves
observadas por el backend para esos agregados son `worker_OVERTIME_WORKING`,
`overtime_ACTIVE`, `overtimeMinutes` y `availableMinutes`; la interfaz no calcula
valores a partir de la página visible de colaboradores. La configuración de las
páginas mantiene una altura estable y las gráficas quedan inmediatamente debajo.

Quedan pendientes pruebas funcionales con datos reales: cambios de zona horaria,
versiones futuras y desactivadas, historial del trabajador con jornadas y
movimientos, series con varios días, errores de permisos/sesión, paginación y
actualización posterior a correcciones. También deben probarse la asistencia web,
geolocalización, comida, límites semanales y Web Push. WhatsApp sólo se conserva
como procedencia histórica y no como integración futura.

### Convenciones de alertas, confirmaciones y estados especiales

El frontend centraliza las confirmaciones bloqueantes en
`apps/frontend/src/components/feedback/ConfirmationModal.tsx`. Las operaciones
de desactivación de zonas y horarios y las intervenciones administrativas lo
utilizan con un título específico, mensaje breve, Cancelar y una acción explícita
(por ejemplo, **Desactivar zona** o **Confirmar intervención**). Cancelar, cerrar
el fondo o pulsar Escape no ejecutan mutaciones; la operación sólo se inicia en
la confirmación. El componente conserva foco en la acción principal, bloquea el
contenido inferior mediante una capa modal y expone estados de procesamiento.

Las notificaciones informativas y de resultado permanecen junto a la operación
que las origina; no se muestran éxitos antes de una respuesta correcta del
backend. Los errores de validación permanecen cerca del formulario y los errores
de consulta conservan sus acciones de reintento. Las confirmaciones no deben
usar `window.alert`, `window.confirm` ni `window.prompt`.

`StatusPages.tsx`, `StatusPages.css` y la pantalla de carga de `App.tsx` usan ahora
la identidad visual de ON TIME para acceso denegado, sesión expirada y preparación
de la sesión. La sesión expirada muestra «Tu sesión ha expirado. Inicia sesión
nuevamente para continuar», limpia el estado mediante `clearExpired` al volver al
login y no modifica los tiempos ni mecanismos del backend. El evento global de
expiración sigue siendo único en `AuthContext` para evitar duplicar avisos cuando
fallan varias consultas simultáneamente.

La auditoría actual no encuentra llamadas a `alert()`, `confirm()` o `prompt()`
en `apps/frontend/src`. Los diálogos de selección de archivos, permisos de
ubicación y otros controles gestionados directamente por el navegador quedan
fuera de esta convención.

### Configuración ADMIN — rediseño provisional

Las tres pestañas de `SettingsPage` conservan sus rutas, consultas y mutaciones,
pero ahora usan una navegación visual por tarjetas y una presentación responsive:
horarios y zonas se muestran como tarjetas compactas, y la configuración general
se agrupa en reglas laborales, cambios programados e historial de sólo
lectura. Los modales de horarios y zonas reutilizan los contratos existentes,
incluyen cierre accesible, apartados desplegables y la confirmación centralizada
para desactivaciones. La facilidad de captura para aplicar las mismas horas a
varios días sólo transforma el formulario al arreglo `days` del contrato; no
añade reglas al backend. La representación del radio de una zona es esquemática,
no un mapa geográfico.

Se usan radios discretos de 4px para tarjetas, controles y modales, y 4–6px en
campos existentes; no se introducen píldoras ni sombras pronunciadas. La
distribución y estos valores son provisionales y deberán revisarse cuando el
diseño definitivo de Figma esté disponible. No se modificaron endpoints,
vigencias, versionado, asignaciones, CSRF ni permisos.

El formulario provisional de horarios utiliza una selección compacta de días y
una casilla de 16px para aplicar las mismas horas. En modalidad uniforme sólo
se muestran las horas de entrada y salida una vez; en modalidad personalizada
se muestran únicamente los días seleccionados en una cuadrícula de tres
columnas. La modalidad uniforme se transforma al arreglo semanal que exige el
contrato y conserva los valores personalizados mientras se alterna el control.
El modal se limita a 540px en escritorio y usa desplazamiento interno cuando
el contenido lo requiere; estos criterios visuales aplican tanto a **Nuevo
horario** como a **Editar horario** y son provisionales.

En **Configuración general**, la zona horaria se comunica mediante una nota
informativa sin exponer un valor que el contrato no proporciona. Los cambios
programados se muestran de forma compacta con fechas `dd/mm/aaaa`, y el
historial se conserva en un modal de sólo lectura abierto mediante **Ver
historial**. Los botones de los formularios mantienen dimensiones compactas y
alineación a la derecha; toda esta distribución sigue siendo provisional.

### PWA — bloque 10

La PWA usa la implementación nativa de Vite y el navegador; no se agregó
`vite-plugin-pwa` ni otra dependencia. El manifest está en
`apps/frontend/public/manifest.webmanifest`, con nombre `ON TIME`, modo
`standalone`, `start_url` y `scope` en `/`, colores institucionales e iconos
SVG de 192 y 512 píxeles. `index.html` publica el manifest, el color de tema y
el favicon.

`apps/frontend/public/sw.js` se registra sólo en contextos seguros y usa una
cache versionada para el app shell, assets estáticos, iconos y manifest. Las
peticiones que no sean `GET`, que sean cross-origin o que usen `/api/` pasan
directamente a la red: no se cachean sesiones, cookies, credenciales, CSRF,
datos personales, coordenadas, jornadas ni respuestas de mutaciones. No existe
cola offline ni solicitud de ubicación desde el service worker. La navegación
usa red primero y sólo recurre al shell cacheado sin conexión; esto no convierte
la asistencia en offline.

Las actualizaciones usan `updateViaCache: 'none'`, eliminan caches antiguas y no
recargan automáticamente. Cuando hay una versión nueva se muestra un aviso
provisional; la recarga ocurre únicamente cuando el usuario elige **Actualizar**.
El punto de mensaje `SKIP_WAITING` queda preparado para Web Push futuro, sin
incorporarlo en este bloque.

`PwaInstallPrompt` usa `beforeinstallprompt` sólo cuando el navegador lo expone,
no aparece si la aplicación ya está instalada y recuerda **Más tarde** durante
siete días. En iOS/Safari muestra instrucciones para Compartir → Agregar a
inicio. En navegadores sin instalación compatible no presenta un aviso y nunca
solicita permisos de notificaciones.

La interfaz muestra un aviso no invasivo cuando el navegador pierde conexión:
registrar asistencia requiere internet y no se conserva ningún registro local.

#### Prueba móvil con HTTPS

La configuración local sirve Vite en `127.0.0.1:5173` y proxifica `/api` a
`127.0.0.1:3000`; esa dirección sólo es accesible desde la computadora. Para
probar un teléfono, usar un entorno HTTPS controlado (staging con Caddy/TLS o un
túnel HTTPS temporal autorizado) que sirva el frontend y mantenga `/api` bajo
el mismo origen. No exponer públicamente backend, PostgreSQL ni credenciales, ni
desactivar `Secure`, `HttpOnly`, CSRF o validaciones de geolocalización. El proxy
HTTPS debe conservar cookies y el mismo origen de `/api`.

Checklist: abrir la URL HTTPS desde el teléfono, instalar desde el aviso o menú
del navegador, cerrar y abrir la aplicación instalada, iniciar sesión y
confirmar la navegación protegida; conceder ubicación sólo al navegador cuando
la pantalla de asistencia lo solicite; observar el resultado real de
`navigator.geolocation` y la respuesta del backend, sin considerar éxito hasta
la confirmación del servidor. Probar en modo avión: la aplicación debe informar
que necesita conexión y no crear una checada pendiente ni mostrar éxito falso.
Para identificar el fallo real, registrar sólo el código/mensaje de error de
geolocalización y el código HTTP/envelope del backend mediante DevTools remotas,
sin coordenadas ni secretos.

Para validar actualización, publicar un build posterior, abrir la versión
anterior, esperar el aviso y elegir **Actualizar**; comprobar que la nueva
versión aparece sin recarga automática. La instalación PWA no altera
autenticación, sesiones, roles, CSRF, idempotencia ni reglas de asistencia.

### Web Push — bloque 11

La sección provisional **Notificaciones** se muestra dentro de la experiencia
del trabajador y consume exclusivamente los contratos existentes:

- `GET /api/push/config` para conocer `enabled` y `publicKey`.
- `GET /api/push/subscriptions` para listar dispositivos activos propios.
- `POST /api/push/subscriptions` para registrar `PushSubscription.toJSON()` y
  una etiqueta opcional del dispositivo.
- `DELETE /api/push/subscriptions/:id` para revocar un dispositivo propio.
- `POST /api/push/subscriptions/:id/test` para encolar la prueba limitada por el
  backend.

Las mutaciones envían la sesión con cookies y `x-csrf-token`. El frontend oculta
la activación si `PUSH_ENABLED=false`, no existe una clave pública válida, el
navegador no soporta Web Push, no hay HTTPS o iOS aún no tiene la PWA instalada.
El permiso sólo se solicita después de pulsar **Activar en este dispositivo**;
nunca se solicita durante login o al cargar la aplicación.

El registro reutiliza una suscripción existente cuando el navegador ya la tiene,
valida la estructura con `pushInputSchema`, guarda sólo el identificador público
del dispositivo en localStorage y evita duplicar la suscripción. Al cerrar
sesión se cancela la suscripción local y el backend revoca la cookie
`push_browser`; no se conserva una suscripción de una cuenta anterior. Los
errores de suscripción caducada, conflicto, permiso denegado y límite de prueba
se muestran como respuestas del backend o mensajes de compatibilidad.

El service worker existente recibe `PushMessage` versión 1 y acepta únicamente
`MEAL_START_REMINDER`, `MEAL_RETURN_REMINDER`, `CHECK_OUT_REMINDER` y `TEST`.
Descarta mensajes caducados, muestra el título, mensaje y `tag` del backend, y
abre o enfoca la aplicación al seleccionar el aviso. El contrato entrega
`/attendance`, pero la ruta real del trabajador es `/employee`; el service worker
realiza esa adaptación al navegar. No registra movimientos, no solicita
ubicación y no ejecuta reglas de asistencia desde una notificación.

Para habilitarlo, el responsable backend debe aplicar la migración de Push,
activar `PUSH_ENABLED=true`, usar `PUSH_PROVIDER=fake` sólo en pruebas aisladas o
`PUSH_PROVIDER=web` en producción, y configurar fuera del repositorio
`PUSH_VAPID_PRIVATE_KEY_PATH`, `PUSH_VAPID_PUBLIC_KEY` y
`PUSH_VAPID_SUBJECT`. La clave privada nunca se incorpora al frontend. El fake
valida suscripciones y permite probar el scheduler sin entrega externa; la
entrega real requiere HTTPS, el par VAPID operativo y probar un navegador/dispositivo
compatible. Las respuestas `ACCEPTED` del proveedor no garantizan que el usuario
haya leído o recibido el aviso.

La validación pendiente en teléfono requiere HTTPS: instalar primero la PWA en
iOS/iPadOS 16.4 o posterior, iniciar sesión, pulsar Activar, aceptar permiso,
confirmar el dispositivo listado y enviar una prueba. Después deben probarse los
tres recordatorios con horarios controlados por backend, cierre de sesión/cambio
de cuenta, revocación, expiración y actualización del service worker. La
instalación y Web Push no sustituyen la conexión necesaria para registrar
asistencia ni introducen registros offline.

## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.

### Validación transversal de formularios

Los formularios reutilizan la validación de `@checador/contracts` antes de cada
mutación; el backend continúa siendo la autoridad definitiva. Los límites
aplicados en la interfaz que están respaldados por los contratos actuales son:

- Contraseñas: entre 12 y 128 caracteres; no se eliminan espacios ni caracteres
  especiales.
- Usuario: entre 3 y 64 caracteres, en minúsculas, con `a-z`, dígitos, punto,
  guion bajo y guion.
- NSS: string opcional de exactamente 11 dígitos cuando se proporciona.
- Nombre de cuenta: 1 a 120; nombre laboral: 1 a 160; número de empleado: 1 a
  40; no se filtran acentos, ñ, diéresis, apóstrofes ni guiones porque el
  contrato no restringe el alfabeto.
- Zonas: nombre hasta 120, descripción hasta 500, latitud entre -90 y 90,
  longitud entre -180 y 180 y radio mayor que cero.
- Motivos: 500 caracteres para cambios de estado/salidas temporales y 1000 para
  intervenciones administrativas.

El teléfono no se limita a 10 dígitos: los contratos actuales soportan captura
internacional (`phone` de 8 a 32 caracteres y teléfono efectivo E.164 de 8 a
15 dígitos más `+`). La interfaz elimina caracteres no compatibles, conserva
signos/separadores internacionales y vuelve a validar la forma E.164 antes de
enviar; no trunca teléfonos existentes silenciosamente.

`PasswordField` centraliza los tres campos de cambio de contraseña, creación y
restablecimiento de contraseña. Usa `type=password` por defecto, un ojo
accesible independiente por campo y `autocomplete` nativo. `SensitiveNssField`
mantiene el NSS como string, lo oculta por defecto, filtra pegado/captura a 11
dígitos y permite revelarlo explícitamente. No se implementó el destello del
último carácter: mantener un control nativo evita romper selección, cursor,
gestores de contraseñas y accesibilidad; el último carácter permanece oculto
hasta que el usuario pulsa el ojo.

Las restricciones de captura se aplican en `onChange`, por lo que cubren
teclado móvil, autocompletado y pegado, sin bloquear navegación o selección.
Contraseñas y NSS no se guardan en almacenamiento web ni se escriben en logs.
El buscador local de Administración de usuarios tiene un límite de interfaz de
100 caracteres, consistente con los límites de búsqueda de trabajadores y
zonas; conserva acentos y puntuación para no alterar la búsqueda legítima.

## Fase 13

[Horas extraordinarias, configuración, permisos y evidencia](HORAS_EXTRA.md). Esta ampliación sustituye la exclusión anterior de horas extra.

### Horas extraordinarias — configuración y vista del trabajador integradas

La configuración backend permite un límite semanal opcional de horas extra
(`weeklyOvertimeLimitMinutes`, de 1 a 1680 minutos), una ventana de inicio y
recordatorios de disponibilidad y de límite. No se debe interpretar el límite
ordinario semanal como límite de horas extra. El backend comienza sin trabajadores
autorizados, sin límite semanal configurado y sin tarifa.

ADMIN puede actualizar la configuración laboral mediante `POST
/api/settings/workforce`, consultar o programar la tarifa mediante `GET/POST
/api/settings/overtime-rate` y consultar su historial. La autorización individual
se cambia con `PUT /api/employees/{id}/overtime/authorization`; ADMIN puede
modificarla y ADMIN/AUDITOR pueden consultar `GET
/api/employees/{id}/overtime/authorization/history` y el saldo de
`GET /api/employees/{id}/overtime`.

EMPLOYEE consulta `GET /api/attendance/me/overtime` y su historial. Cuando
`availableMovements` incluye `OVERTIME_START`, registra el inicio con el mismo
flujo de CSRF, `Idempotency-Key`, geolocalización y
`POST /api/attendance/me/movements`. `CHECK_OUT` finaliza el periodo. ADMIN y
AUDITOR consultan balances y periodos en `/api/overtime`; únicamente ADMIN
consulta `/api/overtime/estimates`.

La configuración general ya integra `weeklyOvertimeLimitMinutes` como horas y
minutos, la opción contractual `null` para “sin límite”, el límite diario fijo de
240 minutos y los cuatro campos de recordatorios de horas extra. Se envía junto
con la configuración laboral existente mediante `POST /api/settings/workforce` y
aparece en las versiones históricas y programadas.

La sección de tarifas también integra `GET/POST /api/settings/overtime-rate` y
`GET /api/settings/overtime-rate/history`: muestra la tarifa vigente, permite
registrarla como cadena decimal MXN con dos decimales y conserva las versiones
anteriores o programadas. La tarifa se aplica desde el siguiente día local y
`RATE_CONFLICT` se muestra sin cerrar ni duplicar la operación.

La edición de cada trabajador integra `GET /api/employees/{id}/overtime`, la
activación o desactivación inmediata mediante `PUT
/api/employees/{id}/overtime/authorization` y el historial de autorizaciones.
Utiliza el identificador del trabajador vinculado, no el de la cuenta, y conserva
CSRF, estados de carga, errores e invalidación de TanStack Query. La UI muestra el
límite diario fijo, el límite semanal, el consumo y el saldo que entrega el backend;
no calcula disponibilidad localmente.

La vista del trabajador consulta `GET /api/attendance/me/overtime` y presenta la
disponibilidad o el periodo activo cuando el balance lo entrega. El botón de inicio
se renderiza exclusivamente cuando `availableMovements` incluye `OVERTIME_START` y
registra el movimiento con el flujo existente de CSRF, geolocalización e idempotencia.
El historial del día traduce `OVERTIME_START` mediante el icono SVG exportado de Figma.
Los movimientos deben depender del backend y de `availableMovements`. El backend actual
conserva el límite semanal previo cuando recibe `null`, por lo que eliminar un límite
ya guardado requiere un ajuste backend pendiente.

El modal de registro de usuario permite solicitar la autorización individual de
horas extra únicamente cuando se crea o completa un trabajador. La cuenta y el
trabajador se crean primero mediante sus endpoints existentes; después se usa
`PUT /api/employees/{id}/overtime/authorization` con el ID del trabajador. Si ese
último paso falla, la interfaz informa el éxito parcial y permite reintentar sólo
la autorización, sin crear nuevamente la cuenta ni el trabajador.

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

## Auditoría integral del frontend y preparación PWA · 2026-12

Se revisaron las rutas y APIs del frontend contra los contratos vigentes, la
documentación de requerimientos y los módulos backend disponibles. No se
modificaron backend, contratos compartidos, `vite.config.ts`, Cloudflare ni el
service worker de configuración de Vite.

### Integraciones completadas en esta revisión

- Reportes: la pantalla administrativa permite seleccionar los nueve tipos
  definidos por el contrato: `ATTENDANCE`, `PUNCTUALITY`, `TEMPORARY_EXITS`,
  `INCIDENTS`, `INTERVENTIONS`, `MEALS`, `OVERTIME`, `WEEKLY_SUMMARY` y
  `OVERTIME_ESTIMATES`. Las columnas y etiquetas nuevas reutilizan los datos del
  endpoint existente; `OVERTIME_ESTIMATES` conserva la restricción administrativa
  del backend y no recalcula importes en el navegador.
- Correcciones administrativas: cuando el detalle contiene incidencias
  justificadas con `justificationId`, Administración de usuarios ofrece
  «Revocar justificación» y usa
  `POST /api/attendance/interventions/revoke-justification`. La acción está
  condicionada a datos reales, conserva `expectedRevision`, CSRF, confirmación e
  invalidación de consultas; no se muestran opciones de revocación inventadas.
- PWA: el service worker usa una nueva versión de caché y estrategia
  network-first para navegación y recursos estáticos, con fallback del shell
  únicamente cuando no hay red. Las respuestas `/api/` no se almacenan en caché.
  La activación elimina cachés antiguas y mantiene la actualización mediante
  `skipWaiting`/`clientsClaim`. Se agregaron al enrutamiento de notificaciones
  los tipos de horas extra `OVERTIME_AVAILABLE`, `OVERTIME_LIMIT_WARNING` y
  `OVERTIME_LIMIT_REACHED`.
- Sin conexión: la interfaz informa que no se guardó ningún registro local y
  permite reintentar la carga. No se creó una cola offline ni se permite
  registrar asistencia sin confirmación del backend.

### Cobertura y pendientes

La manifest existente conserva el nombre ON TIME, `standalone`, `start_url` y
`scope` raíz, además de iconos SVG de 192 y 512 px. El registro del service
worker se realiza sólo en contexto seguro y las rutas de la SPA tienen fallback
al shell. La instalación real en Safari iOS, Android y navegadores de escritorio,
la actualización en dispositivos previamente instalados y la compatibilidad de
iconos Apple deben validarse físicamente; no se consideran comprobadas por el
build.

El backend expone balances, periodos, estimaciones e historial de horas extra.
Las consultas administrativas de balances, periodos y estimaciones quedaron
integradas dentro de Historial de asistencia, sin crear una opción lateral
independiente. El contrato de dashboard no expone un agregado nominal separado
para horas extra; esos indicadores siguen llegando como métricas dinámicas y
estados de colaboradores.

Persisten algunos desacoples de tipos del código frontend heredado en
`EmployeeInformation.tsx`, `AttendanceHistoryPage.tsx` y `EmployeePage.tsx`.
Requieren coordinación con los contratos actuales o una corrección localizada;
no se ocultaron mediante casts ni se alteraron los contratos en esta revisión.

La validación automatizada quedó separada así: typecheck, bundle de Vite,
suite de Vitest y `git diff --check` pasan correctamente. La validación en
Safari iPhone, permisos
de geolocalización, Web Push, instalación PWA, pérdida/recuperación de red y
teclado móvil sigue pendiente de ejecución en dispositivos reales.

## Consultas administrativas de horas extra · 2026-12

La pantalla administrativa `AttendanceHistoryPage` incorpora una pestaña
«Horas extra», sin crear una opción nueva en el menú lateral. La pestaña
«Historial general» conserva sus filtros, registros y gestión de asistencia.

El nuevo panel consulta bajo demanda, únicamente para la vista activa:

- `GET /api/overtime/balances`: balances paginados, con filtro opcional
  `employeeId`.
- `GET /api/overtime/periods`: periodos paginados, con `employeeId`, `from`,
  `to` y `status` cuando se proporcionan.
- `GET /api/overtime/estimates`: estimaciones paginadas con los mismos filtros
  de periodo; permanece en el alcance ADMIN definido por backend.

Las tablas muestran sólo campos presentes en los contratos: límites y consumo
de balances, fechas/estado/duración de periodos y tarifa/importe estimado de
estimaciones. El frontend no calcula saldos, límites ni importes. Los importes
se muestran como informativos en MXN y pueden indicar que no existe tarifa.
Los filtros, estados de carga/error/vacío y paginación se manejan con
TanStack Query; las tablas tienen desplazamiento horizontal interno para
mobile.

La integración queda implementada en `apps/frontend/src/api/overtimeAdmin.ts`,
`apps/frontend/src/components/admin/OvertimeAdminPanel.tsx` y su hoja de
estilos. No se modificaron backend, contratos, rutas laterales, `vite.config.ts`
ni el service worker. La consulta de detalle de un periodo
(`/api/overtime/periods/{id}`) no se agregó porque no forma parte de esta
pantalla.
