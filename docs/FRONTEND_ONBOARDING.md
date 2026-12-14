# Incorporación al equipo frontend

## Producto y alcance

Checador es una instalación independiente para una empresa pequeña. Administra
cuentas, trabajadores y configuración histórica; la asistencia ordinaria se
registrará exclusivamente por WhatsApp con ubicación autorizada. La web sirve para
administración, consulta, reportes y extracción de evidencia según rol. No es SaaS y
no incluye nómina, horas extra, QR/NFC, MFA ni checado web.

Las fases 0, 1 y 2 están implementadas. El backend de fase 3 está disponible; el
frontend integra alta laboral vinculada y cambios de estado, con el resto de su
gestión pendiente. Consultar `REQUIREMENTS.md` para distinguir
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

## Funcionalidad web implementada

- Login.
- Cambio obligatorio y voluntario de contraseña.
- Layout autenticado y navegación básica según roles.
- Gestión ADMIN de cuentas y roles.
- Administración de cuentas con tabla responsive, búsqueda local por nombre visible
  o usuario y filtros por rol/habilitación sobre la respuesta real de `/api/users`.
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
  y trabajadores. Si falla la consulta laboral se muestra un aviso sin ocultar las cuentas.
  El estado mostrado sigue siendo la habilitación de la cuenta, no el estado laboral.
- Pantallas de acceso denegado y sesión expirada.
- Dashboard visual exclusivo ADMIN en `/`, con menú lateral responsive y selección
  local de filtros. Conserva el enlace a cuentas y logout real. El menú muestra
  el nombre visible de la sesión debajo del rol; no incluye cambio de contraseña.
  EMPLOYEE conserva su página inicial de sesión; AUDITOR se dirige a `/auditor`.
- El dashboard todavía no consulta asistencia: muestra cantidades desconocidas (`—`)
  y avisos de disponibilidad pendiente, sin colaboradores ni movimientos simulados.
  Actualizar y paginación del dashboard permanecen deshabilitados. Configuración
  sigue pendiente; el menú Historial de asistencia abre la estructura visual ADMIN.

## Funcionalidad pendiente

- Interfaces completas de trabajadores, teléfonos, historial de estados, horarios, zonas y settings; sus
  contratos y endpoints backend de fase 3 ya están disponibles.
- Historial de asistencia y supervisión (fases 4 y 6).
- Configuración/diagnóstico WhatsApp (fase 5).
- Integración de métricas, filtros, paginación y actualización del dashboard;
  PDF/Excel (fase 7). La selección visual no filtra datos hasta acordar la API.
- Extracción de evidencia para auditor (fase 8).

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
al completar antes de cerrarse. La tabla sigue mostrando el estado de acceso;
el estado laboral se consulta en el modal.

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


### Historial de asistencia ADMIN — estructura visual

Ruta protegida `/admin/attendance`, accesible desde el sidebar para ADMIN, basada
en Figma `70:2186` (1440px, enfoque Desktop First). Reutiliza header, sidebar,
fuentes, tokens e iconos existentes; calendario y separador de fechas se exportaron
como SVG originales desde el MCP. La tabla conserva las siete columnas del diseño
(Número, Nombre completo, Movimiento, Fecha, Hora, Plataforma, Motivo), con un
contenedor de 577px de altura mínima en escritorio. En pantallas menores los filtros
se apilan y la tabla permite desplazamiento horizontal sin desbordar la página.

No hay endpoint, contrato compartido ni servicio de historial/movimientos/jornadas.
La pantalla muestra disponibilidad pendiente, no una respuesta vacía de una API.
No copia los registros de ejemplo de Figma, no genera estadísticas y no consulta
endpoints ficticios. Fechas inicial/final y Limpiar filtros funcionan localmente;
trabajador, tipo de movimiento y Aplicar filtros quedan deshabilitados. No hay
interacciones de prototipo definidas en el nodo de Figma. Los campos de fecha usan
el selector nativo accesible con presentación día/mes/año y placeholder
`dd/mm/aa`, en lugar de la fecha ficticia `00/00/00` del mockup.

Pendiente de coordinación backend: contratos de movimientos y consulta paginada,
filtros de trabajador/fechas/tipo, errores y permisos, representación de fecha/hora,
motivos y procedencia. Los estados ACTIVE/SUSPENDED/INACTIVE son laborales y no se
reutilizan como tipos de movimiento. `MOBILE` en Figma no es una plataforma definida
en los contratos actuales; no se interpreta como WhatsApp ni se crea un enum local.
El catálogo real de trabajadores (`listEmployees`) podrá alimentar el filtro cuando
se conecte la consulta de asistencia. El historial propio EMPLOYEE y la consulta
AUDITOR quedan pendientes de sus flujos y contratos; esta pantalla no amplía sus
permisos. No hay exportación ni paginación visual en este nodo y no se agregan.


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
agregan pantallas para ellos.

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
contenedor fluido compartido de hasta 1360px para cabecera, navegación y ambas
vistas. Desde 1024px se amplía la columna de movimientos del día y se alinean
filtros y rango de fechas horizontalmente; los controles mantienen anchos
acotados. Las tarjetas vacías se ajustan al contenido sin alturas mínimas de móvil. No se reproduce la barra del sistema
operativo (hora/batería) del mockup; se respetan safe areas del dispositivo.

Integración real: `GET /api/auth/me` para sesión/nombre; `POST /api/auth/logout`
con CSRF y manejo de progreso/error/reintento. Se conservan `/api/auth/csrf`,
`/api/auth/login` y `/api/auth/change-password` del flujo existente. No se consulta
`/api/employees`: sus GET (incluido detalle) sólo autorizan ADMIN/AUDITOR; filtrar
ese catálogo en el cliente no sería una consulta propia segura.

Pendiente backend: perfil laboral propio, estado operativo/jornada, movimientos
del día e historial propio paginado y filtrado (fases 4–6). No existen endpoints ni
contratos públicos de asistencia. Actualizar y Tipo de movimiento quedan
inactivos; fechas mantienen selección local y límites cruzados sin solicitudes.
El estado se muestra como no disponible y última actualización como «—»; no se
infieren ACTIVE, WORKING, vínculo laboral ni falta de movimientos desde la sesión.
`enabled` corresponde a la cuenta, ACTIVE/SUSPENDED/INACTIVE al perfil laboral y
los estados de jornada requieren su contrato propio. No se muestran fechas ni
registros de ejemplo de Figma, ni una respuesta vacía atribuida a una API.

Dudas/incompatibilidades pendientes: acordar los valores de movimiento y su
correspondencia con «En jornada», «Salida temporal» y «Fin de jornada» del diseño,
zona horaria, fechas inclusivas y paginación. El icono verde de jornada activa se
sustituye por un indicador neutro mientras el estado sea desconocido. La cabecera
compartida conserva el menú de cuenta del diseño de historial; no se inventan
pantallas de perfil. Los tamaños táctiles amplían algunos controles de 35/39px.
No hay botón web de entrada/salida: el registro está previsto mediante WhatsApp
(fase 5). No se requiere exportar iconos adicionales para estos estados vacíos.
