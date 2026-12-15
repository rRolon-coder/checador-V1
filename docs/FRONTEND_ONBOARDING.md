# Incorporación al equipo frontend

## Producto y alcance

Checador es una instalación independiente para una empresa pequeña. Administra
cuentas, trabajadores y configuración histórica; la asistencia ordinaria se
registra exclusivamente por WhatsApp con ubicación autorizada. La web sirve para
administración, consulta, reportes y extracción de evidencia según rol. No es SaaS y
no incluye nómina, horas extra, QR/NFC, MFA ni checado web.

Las fases 0, 1 y 2 y el backend de fases 3 a 7 están implementados. El frontend
integra cuentas, alta laboral vinculada, cambios de estado y consultas administrativas
de historial y dashboard, con las limitaciones descritas en sus secciones. Las correcciones, reportes y el resto de la gestión laboral requieren
integración frontend. La extracción de evidencia de fase 8 sigue pendiente.
Consultar `REQUIREMENTS.md` para distinguir decisiones aprobadas de propuestas.

## Roles

- `ADMIN`: administra cuentas, trabajadores y configuración; dispone de consultas,
  correcciones y reportes en backend, con integración web parcial.
- `EMPLOYEE`: puede consultar su asistencia propia mediante la API; las vistas web
  están pendientes de conectarse. No registra asistencia desde la web.
- `AUDITOR`: dispone de consultas laborales, asistencia y reportes en backend;
  su panel web de extracción de evidencia sigue pendiente de fase 8. No modifica datos.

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

Los contratos `attendance.ts` distinguen movimientos (`CHECK_IN`, `TEMPORARY_EXIT`,
`TEMPORARY_RETURN`, `CHECK_OUT`), estado operativo (`OUTSIDE`, `WORKING`,
`ON_PERMISSION`) y estado de jornada (`OPEN`, `COMPLETED`, `INCOMPLETE`). Ninguno
sustituye el estado laboral ni `user.enabled`. La consulta de estado devuelve
`employeeId`, `workDate`, `dayId` nullable y movimientos disponibles; no autoriza
agregar botones web de checado. `/days` pagina jornadas, no movimientos: admite
`employeeId`, `from`, `to` y `status`; el detalle devuelve los movimientos del día.

La fase 5 backend implementa `GET/POST /api/webhooks/whatsapp`, conversación
persistente, inbox/outbox y proveedor fake/Meta. El webhook verifica token/firma y
no es una API de sesión para React. El proveedor fake permite pruebas sin llamadas
externas; no existe endpoint público de simulación. Consultar README, sección
«Probar con el proveedor fake», para las pruebas aisladas con base `_test`; no son
un seed para poblar la aplicación. La conexión real con Meta requiere validación
operativa y configuración del backend; nunca exponer sus secretos en `VITE_*`.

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
  nombre completo. El backend establece ACTIVE; sólo se cierra al completar ambos
  pasos y actualizar las consultas de usuarios y trabajadores. Los errores
  mantienen los datos para corregirlos. Conserva usuario, nombre visible (obligatorio
  en la API aunque no figure en el mockup), contraseña temporal y roles compatibles.
  La tabla obtiene el número real consultando todas las páginas de `/api/employees`
  y relacionando `employee.userId` con `user.id`; muestra `—` sin trabajador vinculado.
  La consulta se invalida al registrar el perfil y el botón Actualizar recarga cuentas
  y trabajadores, además de la asistencia. Si falla la consulta laboral se muestra un
  aviso sin ocultar las cuentas ni presentar filtros incompletos como resultados completos.
  El estado mostrado es operativo: En jornada, Fuera con permiso o Fuera de jornada;
  no representa la habilitación de la cuenta ni el estado laboral.
- Pantallas de acceso denegado y sesión expirada.
- Dashboard exclusivo ADMIN en `/`, con menú lateral responsive, filtros reales y
  logout. EMPLOYEE se dirige a `/employee`; AUDITOR se dirige a `/auditor`.
  Configuración sigue pendiente; Historial de asistencia mantiene su ruta ADMIN.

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
ordenado y paginado por movimiento que incluya los cuatro tipos y su procedencia.
No se presenta la actividad de la página visible como si fuera global. Se necesita
un endpoint agrupado con nombre/número, tipo, hora efectiva, procedencia y paginación.
Los reportes de puntualidad sólo cubren entradas y salidas definitivas; no sustituyen
esa consulta. Los controles de actividad permanecen deshabilitados. Para escalas
mayores conviene que calendario incluya los resúmenes de movimientos y evitar
consultas por detalle; hoy se limita a los seis colaboradores visibles.

## Funcionalidad pendiente

- Interfaces completas de trabajadores, teléfonos, historial de estados, horarios, zonas y settings; sus
  contratos y endpoints backend de fase 3 ya están disponibles.
- Completar las limitaciones del historial ADMIN, conectar el historial EMPLOYEE y desarrollar su
  renderizado de movimientos; comparación original/efectiva y editor de correcciones.
  Los contratos backend de fases 4 y 6 ya están disponibles.
- Configuración/diagnóstico WhatsApp (fase 5).
- Consulta global de actividad reciente del dashboard;
  gráficas y descargas PDF/Excel. Los contratos y endpoints de fase 7 ya están
  disponibles, pero la selección visual actual todavía no filtra datos remotos.
- Extracción de evidencia para auditor (fase 8).

Usar los contratos publicados para las integraciones pendientes. Las diferencias
entre Figma y la API requieren coordinación; no inventar endpoints ni datos ni
considerar una pantalla visual como integración terminada.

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
existentes sobre cuentas y perfiles, se refresca cada 60 segundos y mediante
Actualizar. Los filtros locales operan sobre las colecciones completas. Una falla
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

Número y nombre usan employeeNumber/fullName; Movimiento usa los cuatro tipos del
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

Pendiente: fase 8, contrato y endpoint de solicitud de extracción, estado de
preparación y descarga de ZIP con evidencia, manifiesto y reportes. El núcleo de
integridad de fase 2 no expone esta extracción. Extraer datos queda deshabilitado
con aviso de disponibilidad pendiente; las fechas sólo mantienen selección local,
sin solicitudes ficticias ni archivos vacíos presentados como exportaciones.

Incompatibilidades/dudas: el título Panel de auditoría de Figma no autoriza ejecutar
una auditoría, verificar evidencia ni emitir dictámenes; RF-09 sólo permite
extracción. Figma ofrece fechas opcionales, pero falta acordar su semántica (zona
horaria, inclusividad, tipo de fecha y alcance sin límites) y cómo se traducen a
segmentos consecutivos/cadena completa. Los avisos de alcance sobre terceros y los
estados reales de preparación/error/vacío se integrarán con ese contrato; no se
simulan. El placeholder `dd/mm/aa` sustituye la fecha ficticia `00/00/00` y usa el
selector nativo accesible. La atenuación del botón y el aviso son estados de
indisponibilidad que no aparecen en el mockup activo.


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

Estado actual ya consulta `GET /api/attendance/state` con la cookie de sesión;
para EMPLOYEE no envía employeeId ni consulta catálogos administrativos. La clave
TanStack incluye usuario y roles. El employeeId y workDate devueltos alimentan
`GET /api/attendance/history/:employeeId/:workDate`, que devuelve original,
proyección efectiva e intervenciones. No se duplican `/days/:id` y `/movements`.
Incluso sin dayId se consulta history para detectar reconocimientos exclusivamente
administrativos; sólo ATTENDANCE_HISTORY_NOT_FOUND (404) sin jornada original se
interpreta como ausencia de historial. Los demás errores no se convierten en vacío.

WORKING/ON_PERMISSION/OUTSIDE usan la representación visual compartida. dayStatus
OPEN/COMPLETED/INCOMPLETE se explica por separado; sin jornada no se inventa salida
ni falta. Se muestran movimientos efectivos, motivos, justificaciones y procedencia;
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
adaptación desktop. Reutiliza getOwnAttendanceState para resolver exclusivamente
el vínculo de la sesión, con el mismo tratamiento de ADMIN+EMPLOYEE de Estado
actual. No toma employeeId desde navegación o filtros. El backend conserva la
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
usa workDate incluso si effectiveAt corresponde a otra fecha UTC. Se presentan
movimientos efectivos, motivo, procedencia, justificación e invalidación cuando
corresponde, con los iconos compartidos. Una jornada sin movimientos puede ser un
reconocimiento/justificación y no se interpreta como falta. Hay estados de carga,
error con reintento, historial vacío y ausencia de coincidencias por fecha.

La paginación compacta indica página actual/total de páginas de **jornadas**, nunca
un total de movimientos; se oculta con cero o una página. Conserva áreas táctiles
44px y colores institucionales, sin hover verde. El filtro por tipo de movimiento
permanece deshabilitado con «Próximamente disponible»: no hay parámetro remoto y
filtrar una página local daría resultados incompletos.

Sigue pendiente exponer timezone a EMPLOYEE: las horas están explícitamente en
UTC, no en la zona del navegador ni una zona de instalación asumida. La consulta
Figma `71:2717` volvió a fallar por límite MCP; guía `93:56` igualmente pendiente de
verificación. Se conserva la interfaz existente y se reutilizan estilos e iconos,
sin afirmar una nueva comprobación visual. No se modificó Estado actual, el backend,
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
