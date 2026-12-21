# Auditoría técnica frontend frente a los cambios de backend

Fecha de auditoría: 2026-12-17

Rama revisada: `develop-front`

Alcance: análisis documental y estático. No se modificó código, no se instalaron dependencias, no se ejecutaron pruebas extensivas y no se realizaron commits ni push.

## 1. Base de comparación

Se revisaron los commits solicitados, el README actual, la documentación de fases 10–12, los contratos de `@checador/contracts`, las rutas y servicios backend, las migraciones 0009–0015 y el árbol actual de `apps/frontend`.

| Commit | Cambio confirmado | Evidencia principal |
|---|---|---|
| `2359205` | `hireDate` y `socialSecurityNumber` en trabajadores. | `employees.ts`, `employee-routes.ts`, migración `0009_employee_hire_date_nss.sql`. |
| `32776ed` | Retiro de webhook, providers, workers, OpenAPI y pruebas de WhatsApp. | `apps/backend/src/modules/whatsapp/*` eliminado; `phase5-openapi.ts` eliminado. |
| `9de321a` | Asistencia web, retiro de WhatsApp, comidas programadas y límite ordinario semanal. | Migraciones `0010`–`0014`, contratos `attendance.ts`, `schedules.ts`, `settings.ts`, `CHECADO_WEB.md`, `COMIDAS.md`. |
| `774c20a` | Suscripciones Web Push y recordatorios programados. | Migración `0015_push_reminders.sql`, `push.ts`, `modules/push`, `PUSH.md`. |

Conclusión general: el frontend conserva una base funcional amplia para administración, consulta, correcciones y reportes, pero su flujo personal de asistencia todavía consume el contrato anterior de consulta y no implementa el nuevo registro web. Además, mantiene referencias activas a WhatsApp que ahora son incompatibles.

## 2. Estado actual resumido

### Ya existe en frontend y continúa siendo reutilizable

- Autenticación por sesión, cookies same-origin, CSRF, TanStack Query y manejo del envelope de errores.
- Navegación protegida para `ADMIN`, `EMPLOYEE` y `AUDITOR`.
- Gestión de cuentas y alta laboral parcial.
- Gestión de estados laborales, horarios, asignaciones, zonas y configuración histórica.
- Dashboard administrativo, historial de asistencia, correcciones, reportes y extracción de evidencia.
- Componentes reutilizables: modales nativos accesibles, confirmaciones, filtros, tarjetas de estado, paginación, estados de carga/error/vacío y estilos responsive.

### Incompatible o incompleto frente al backend actual

1. `EmployeePage` consulta `/api/attendance/state` y el historial legacy; no usa `/api/attendance/me/state` ni registra movimientos.
2. `movementPresentation` no contiene `ON_MEAL`, `MEAL_START` ni `MEAL_END`. El `Record<AttendanceMovementType>` queda desactualizado frente al contrato ampliado.
3. El alta y edición no muestran ni envían `hireDate` ni `socialSecurityNumber`.
4. La UI de teléfono de WhatsApp y la configuración `/api/settings/whatsapp` quedaron obsoletas.
5. Los formularios de horarios no capturan comida ni muestran `summary`/límite semanal.
6. No existe integración de `/api/push/*`, `PushManager`, service worker, permiso de notificaciones ni manejo de la cookie `push_browser`.
7. El historial del trabajador muestra horas UTC por falta de un contrato personal de zona horaria; esto sigue siendo una limitación confirmada, no debe resolverse con la zona del dispositivo.

## 3. Funcionalidades que dejaron de ser compatibles

### 3.1 WhatsApp

El backend ya no monta `GET/POST /api/webhooks/whatsapp`, no conserva providers ni workers y la migración `0011` retira tablas operativas y tipos exclusivos. No debe existir un flujo nuevo de asistencia, configuración o diagnóstico basado en WhatsApp.

Archivos frontend afectados:

- `apps/frontend/src/components/admin/CreateUserModal.tsx`: campo, textos, validación y paso de teléfono WhatsApp.
- `apps/frontend/src/components/admin/EmployeeInformation.tsx`: alta, baja e historial de teléfonos, si el producto confirma que ya no se administrarán teléfonos.
- `apps/frontend/src/api/employeeManagement.ts`: `setEmployeePhone`, historial y contratos de teléfono. No eliminar automáticamente el contrato si todavía se requiere consultar historia histórica; coordinar su deprecación.
- `apps/frontend/src/api/settings.ts`: `saveWhatsappSettings` llama a `/api/settings/whatsapp`, ruta que ya no existe.
- `apps/frontend/src/components/settings/GeneralSettingsTab.tsx` y `useSettings.ts`: tarjetas, formularios, tipos, historial y cambios programados de WhatsApp.
- Tests de `CreateUserModal`, `UserManagementPage`, `SettingsPage` y mocks que esperan teléfono o `whatsapp`.

Acción recomendada: retirar primero la UI y llamadas activas; conservar tipos únicamente mientras el backend mantenga respuestas históricas compatibles. No borrar evidencia ni reescribir registros históricos. Prioridad: **P0 — bloqueo de compatibilidad**.

### 3.2 Supuestos de asistencia anterior

También son obsoletos:

- exigir teléfono para que un trabajador pueda checar;
- mostrar que EMPLOYEE sólo consulta y nunca registra;
- usar motivos libres para inferir comida;
- habilitar botones web sin ubicación, CSRF e idempotencia;
- asumir que `OUTSIDE`, `WORKING` y `ON_PERMISSION` son todos los estados posibles.

## 4. Trabajadores: fecha de contratación y NSS

### Contrato confirmado

`employeeSummarySchema` incluye `hireDate: string | null`. `employeeDetailSchema` añade `socialSecurityNumber?: string | null`, visible únicamente en detalle para `ADMIN`. Las solicitudes aceptan ambos campos como opcionales:

```json
{
  "employeeNumber": "EMP-005",
  "fullName": "Ana Pérez",
  "hireDate": "2022-08-15",
  "socialSecurityNumber": "01234567890"
}
```

Reglas confirmadas:

- `hireDate` es fecha laboral `YYYY-MM-DD`, sin conversión UTC; `null` elimina y omitir conserva.
- NSS es texto de exactamente 11 dígitos; no usar número JavaScript ni consultar IMSS.
- NSS es único en backend. El conflicto esperado es `EMPLOYEE_NSS_CONFLICT` (`409`).
- El NSS no aparece en listados ni para `AUDITOR`; no debe ir a logs, analytics, URLs, localStorage ni fixtures innecesarios.
- La fecha no altera calendarios ni genera ausencias.

| Endpoint | Método | Roles | Entrada/salida | Estado frontend |
|---|---|---|---|---|
| `/api/employees` | `POST` | `ADMIN` + CSRF | `createEmployeeRequestSchema`; devuelve `employeeDetailSchema`. | Existe `createEmployee`, pero sólo envía número, nombre y vínculo. Falta UI de fecha y NSS. |
| `/api/employees/:id` | `GET` | `ADMIN`, `AUDITOR` | Devuelve detalle; NSS sólo para ADMIN. | `getEmployee` existe; falta presentar ambos campos con control de privacidad. |
| `/api/employees/:id` | `PATCH` | `ADMIN` + CSRF | `updateEmployeeRequestSchema`; omitir conserva, `null` elimina. | `updateEmployee` existe; `EmployeeInformation` no expone fecha/NSS. |
| `/api/employees` | `GET` | `ADMIN`, `AUDITOR` | Resumen paginado; nunca contiene NSS. | Listado existente es compatible y debe mostrar `hireDate` si el diseño lo requiere. |

Archivos afectados: `CreateUserModal.tsx`, `EmployeeInformation.tsx`, sus CSS/tests, `api/employees.ts`, `api/employeeManagement.ts`, tipos importados desde `@checador/contracts`.

Dependencias: primero actualizar formularios y validación Zod; después resolver conflictos de NSS y las invalidaciones de TanStack Query. El alta en dos pasos cuenta → trabajador sigue siendo no atómica; conservar la recuperación existente de respuestas perdidas.

Prioridad: **P1**, después de retirar las referencias bloqueantes de WhatsApp.

## 5. Horarios, comidas y límite semanal

### Contratos confirmados

`scheduleDaySchema` ahora permite, en días laborables, `mealStartTime` y `mealEndTime`, ambos dentro estrictamente de `startTime` y `endTime`. Los días de descanso deben mantener horas nulas. Cada versión puede incluir:

```json
{
  "summary": {
    "workdayCount": 5,
    "restDayCount": 2,
    "restWeekdays": [6, 7],
    "weeklyGrossMinutes": 2700,
    "weeklyMealMinutes": 300,
    "weeklyOrdinaryMinutes": 2400,
    "weeklyLimitMinutes": 2400,
    "exceedsWeeklyLimit": false
  }
}
```

El límite ordinario semanal inicial es 2880 minutos y `mealReturnToleranceMinutes` inicial es 0. Los cambios tienen vigencia al día siguiente. Reducir el límite de forma incompatible devuelve `WEEKLY_ORDINARY_LIMIT_EXCEEDED` y no debe ocultarse como error genérico.

| Endpoint | Método | Roles | Entrada/salida | Estado frontend |
|---|---|---|---|---|
| `/api/schedules/preview` | `POST` | `ADMIN` + CSRF | Mismo nombre y siete días que alta; `?version=true` permite previsualizar versión futura. Devuelve resumen y días. | La API `schedules.ts` no expone `preview`; `ScheduleModal` no tiene campos de comida ni resumen. |
| `/api/schedules` | `POST` | `ADMIN` + CSRF | `createScheduleRequestSchema` con siete días y comida opcional. | Alta existente; falta ampliar formulario y mostrar resultado. |
| `/api/schedules/:id/versions` | `POST` | `ADMIN` + CSRF | `createScheduleVersionRequestSchema`; devuelve `scheduleVersionSchema`. | Edición existente; falta comida/resumen. |
| `/api/schedules/:id`, `/versions` | `GET` | `ADMIN`, `AUDITOR` | Versión actual o historia, incluida comida y resumen. | Lecturas existentes; deben actualizar representación. |
| `/api/settings/current` | `GET` | `ADMIN`, `AUDITOR` | `settingsSnapshotSchema`; workforce contiene límite, tolerancia y recordatorios. `whatsapp: null` en snapshot actual. | La UI bloquea si `whatsapp` es nulo; queda incompatible aunque workforce exista. |
| `/api/settings/workforce` | `POST` | `ADMIN` + CSRF | Tolerancias, `weeklyOrdinaryLimitMinutes`, `mealReturnToleranceMinutes` y flags/anticipaciones de recordatorios. Devuelve versión workforce. | La UI sólo envía las tres tolerancias antiguas. |
| `/api/settings/history`, `/programmed` | `GET` | `ADMIN`, `AUDITOR` | Historial/programadas; backend conserva forma histórica con `whatsapp` vacío o legado. | Frontend lo presenta como configuración vigente de WhatsApp; debe separar legado de configuración activa. |

Archivos afectados: `ScheduleModal.tsx`, `scheduleForm.ts`, `SchedulesTab.tsx`, `api/schedules.ts`, `GeneralSettingsTab.tsx`, `useSettings.ts`, `api/settings.ts`, tests y estilos.

Dependencias:

1. Ampliar contratos/fixtures y formularios.
2. Validar localmente sólo la forma del contrato; el backend es autoridad para límite, vigencia y reducción incompatible.
3. Mostrar el resumen del preview antes de guardar.
4. Integrar configuración de recordatorios junto con Push, no antes.

Prioridad: **P1** para horario/límite; **P2** para el acabado visual.

## 6. Asistencia web personal

### Endpoints confirmados

| Endpoint | Método | Roles | Contrato y respuesta |
|---|---|---|---|
| `/api/attendance/me/state` | `GET` | `EMPLOYEE` vinculado | `personalStateSchema`: estado operativo, movimientos disponibles, comida, próximo cambio, estado laboral, horario programado, hora del servidor y restricción. `Cache-Control: no-store`. |
| `/api/attendance/me/movements` | `POST` | `EMPLOYEE` vinculado + CSRF | Header `Idempotency-Key` UUID nuevo por acción. Cuerpo `webMovementSchema`. `201` crea; `200` recupera el mismo folio/idempotencia. Respuesta `webReceiptSchema`. |

El cuerpo debe tener esta forma:

```json
{
  "type": "CHECK_IN",
  "location": {
    "latitude": 19.24,
    "longitude": -103.72,
    "accuracyMeters": 6
  }
}
```

Para `TEMPORARY_EXIT` el motivo es obligatorio, de 1–500 caracteres. Para `CHECK_IN`, `TEMPORARY_RETURN`, `MEAL_START`, `MEAL_END` y `CHECK_OUT` se omite `reason`. No encolar acciones sin conexión. Si se pierde la respuesta, repetir exactamente el mismo cuerpo y la misma clave.

Errores confirmados que requieren mensajes claros en español:

- `401`: sesión expirada; redirigir al flujo de sesión.
- `403`: cuenta sin vínculo, estado laboral sin acceso o CSRF/permisos.
- `409`: conflicto de estado, jornada, configuración geográfica, horario, límite de corte, idempotencia o comida (`MEAL_NOT_IN_PROGRESS`, `ATTENDANCE_CUTOFF_REACHED`, etc.).
- `429 RATE_LIMITED`: máximo 30 intentos por cuenta y minuto.
- `EMPLOYEE_ACCOUNT_NOT_LINKED`: no renderizar botones de asistencia.

### Cambios necesarios en frontend

`apps/frontend/src/api/employeeAttendance.ts` actualmente llama a `/api/attendance/state` y sólo consulta. Debe:

- usar `/api/attendance/me/state` para EMPLOYEE;
- agregar un cliente tipado para `POST /api/attendance/me/movements`;
- generar `crypto.randomUUID()` por acción y conservarlo sólo durante el reintento de esa acción;
- obtener ubicación actual con `navigator.geolocation.getCurrentPosition`, alta precisión y `maximumAge: 0`;
- enviar `accuracyMeters` positivo junto con latitud/longitud;
- deshabilitar doble envío y mostrar estados de localización, permiso denegado, timeout, posición inválida y error de red;
- no usar la zona del dispositivo para convertir la hora laboral;
- actualizar el estado desde el recibo y después del momento `nextStateChangeAt`.

`EmployeeStatusPage` debe reemplazar el botón meramente informativo por acciones según `availableMovements`. La autorización visual nunca sustituye la validación backend.

Prioridad: **P0**, porque es el cambio funcional principal de fase 10.

## 7. Estados y movimientos de asistencia

### Estados confirmados

| Tipo | Valores nuevos/actuales | Impacto |
|---|---|---|
| Estado operativo | `OUTSIDE`, `WORKING`, `ON_PERMISSION`, `ON_MEAL` | Añadir `ON_MEAL` a `presentation/attendance.ts`, filtros y tarjetas. |
| Movimiento | `CHECK_IN`, `TEMPORARY_EXIT`, `TEMPORARY_RETURN`, `MEAL_START`, `MEAL_END`, `CHECK_OUT` | Añadir iconos/etiquetas para comida y revisar `Record<AttendanceMovementType>`. |
| Jornada | `OPEN`, `COMPLETED`, `INCOMPLETE` | Mantener distinción: `INCOMPLETE` no inventa una salida. |
| Incidencias de comida | `MEAL_NOT_TAKEN`, `MEAL_RETURN_LATE`, `MEAL_RETURN_MISSING`, `MEAL_PARTIAL_OVERLAP` | Mostrar como incidencias informativas, no como nómina. |

Transiciones confirmadas:

- `OUTSIDE → WORKING`: `CHECK_IN`.
- `WORKING → ON_PERMISSION`: `TEMPORARY_EXIT`.
- `ON_PERMISSION → WORKING`: `TEMPORARY_RETURN`.
- `WORKING → ON_MEAL`: `MEAL_START`.
- `ON_MEAL → WORKING`: `MEAL_END`.
- `WORKING` u `ON_PERMISSION → OUTSIDE`: `CHECK_OUT`.
- Una comida por jornada; regreso obligatorio para considerar comida completa.

La presentación actual en `presentation/attendance.ts`, `AdminDashboardPage.tsx`, `EmployeePage.tsx`, `EmployeeHistoryPage.tsx` y `AttendanceCorrectionModal.tsx` no cubre los valores nuevos. Prioridad: **P0** para evitar errores de renderizado y **P1** para el diseño de incidencias.

## 8. Geolocalización, zonas, permisos y errores

Requisitos backend confirmados:

- Solicitar ubicación actual en cada acción; no reutilizar ubicación anterior ni usar `maximumAge` distinto de cero para registrar.
- Validar permiso del navegador antes de la acción, pero repetir el manejo si el usuario lo revoca.
- No pedir ubicación en segundo plano ni desde el service worker.
- Latitud y longitud dentro de rangos; `accuracyMeters` positivo.
- El backend selecciona y valida la zona autorizada, la versión vigente y la misma zona de la jornada; el frontend no calcula distancia ni decide la zona.
- La precisión es informativa y no certifica presencia.
- Revocación de zona, cambio de estado laboral, horario no aplicable, corte y cambios concurrentes llegan como errores estables; mostrar el `message` español y usar `code` para acciones.

Archivos nuevos/reutilizables recomendados: `api/attendanceWeb.ts`, hook `useGeolocation`, componente de permiso/ubicación y un componente de acción de movimiento. Reutilizar `ApiClientError`, `ConfirmationModal`, estilos de botones y estados existentes. No añadir mapas ni una librería geoespacial.

## 9. Dashboard, historial, estadísticas, reportes y correcciones

### Dashboard

El dashboard administrativo existente consulta analytics y calendario, y debe conservarse como fuente de métricas. No debe recalcular comida, duración neta o límites semanales en frontend. Debe aceptar `ON_MEAL`, `MEAL_START` y `MEAL_END` en detalles, y mostrar `null` como desconocido.

La actividad reciente global continúa pendiente de un endpoint backend específico. No convertir los movimientos visibles de una página en actividad global.

### Historial laboral

`EmployeeInformation.tsx` ya consulta estado, teléfonos, asignaciones y snapshot. Debe añadir hire date/NSS y retirar o separar el teléfono legacy. La instantánea de configuración no sustituye un historial completo de todas las versiones; no inventar una colección histórica.

### Historial de asistencia

`EmployeeHistoryPage.tsx` y `AttendanceHistoryPage.tsx` ya consultan historia y correcciones, pero:

- el filtro de tipo sigue deshabilitado;
- `movementPresentation` no cubre comida;
- el historial personal sigue mostrando UTC por falta de zona horaria autorizada;
- `meal`, `originalMeal` y `effectiveMeal` no se muestran;
- los incidentes y duraciones desconocidas deben diferenciarse de cero;
- las vistas original/efectiva deben conservar el cálculo de comida sin modificar hechos originales.

### Estadísticas y reportes

Los endpoints de fase 7 siguen siendo válidos para `ADMIN` y `AUDITOR`:

- `GET /api/analytics/calendar`;
- `GET /api/analytics/dashboard/operational`;
- `GET /api/analytics/dashboard/statistics`;
- `GET /api/analytics/reports/:type`;
- `GET /api/analytics/reports/:type/export?format=xlsx|pdf`.

Los reportes no deben clasificar `WORKDAY_NO_RECORD` como falta injustificada, ni convertir `null` a cero. Deben reflejar `MEAL_*`, duraciones netas/informativas e intervenciones sólo cuando el contrato los entregue. `ReportsPage.tsx` y `api/reports.ts` ya son reutilizables; requieren revisar columnas, etiquetas y fixtures, no una reimplementación del cálculo.

### Correcciones administrativas

Las mutaciones existentes `POST /api/attendance/interventions/{justify|complete|correct|invalidate}` con `expectedRevision`, motivo y CSRF siguen siendo válidas para `ADMIN`. Deben aceptar y presentar comidas en el detalle original/efectivo, sin crear GPS ficticio ni reescribir movimientos firmados. Los conflictos `409 ATTENDANCE_INTERVENTION_REVISION_CONFLICT` deben conservar el flujo actual de recarga.

Prioridad: **P1** para historial/detalle y correcciones de comida; **P2** para columnas y acabado de dashboard/reportes.

## 10. Conversión a PWA

El backend documenta PWA y Push por separado; en el frontend actual no se observan manifest, service worker ni registro de Push.

Requisitos confirmados:

- servir la aplicación mediante HTTPS en producción;
- añadir `manifest.webmanifest`, iconos y metadatos de instalación;
- registrar un service worker sin interceptar de forma insegura `/api` ni cachear respuestas personales;
- mantener navegación interna a `/attendance` para los mensajes Push;
- soportar instalación en iOS/iPadOS 16.4+ desde pantalla de inicio;
- la asistencia debe funcionar aunque Push no sea compatible o el usuario lo rechace;
- no solicitar ubicación desde el service worker ni en segundo plano.

La estrategia de caché, actualización del service worker, fallback offline y soporte exacto de navegadores requieren aclaración/decisión frontend. No encolar movimientos offline porque el contrato exige ubicación actual e idempotencia por acción.

Archivos previstos: `index.html`, `main.tsx`, nuevo `public/manifest.webmanifest`, nuevo service worker y un módulo de registro. Prioridad: **P1**, después de que la asistencia web sea estable.

## 11. Web Push

### Contratos y permisos

Sólo una cuenta `EMPLOYEE` vinculada puede usar estas rutas. Las mutaciones requieren CSRF y las respuestas son contratos de `packages/contracts/src/push.ts`.

| Endpoint | Método | Entrada/salida | Implementación actual |
|---|---|---|---|
| `/api/push/config` | `GET` | `pushConfigSchema`: `{ enabled, publicKey }`. | No existe cliente frontend. |
| `/api/push/subscriptions` | `GET` | Lista `pushDeviceSchema` de dispositivos propios activos. | No existe cliente frontend. |
| `/api/push/subscriptions` | `POST` | `PushSubscription.toJSON()` validado por `pushInputSchema`; devuelve `201 pushDeviceSchema`. | Falta integración. |
| `/api/push/subscriptions/:id` | `DELETE` | Revoca dispositivo propio; `204`. | Falta integración. |
| `/api/push/subscriptions/:id/test` | `POST` | Encola prueba; `202`; una por minuto y cuenta. | Falta integración. |

Flujo requerido:

1. Consultar `/api/push/config`; si `enabled=false` o no hay `publicKey`, ocultar/inhabilitar activación sin romper asistencia.
2. Tras una acción explícita **Activar avisos**, comprobar HTTPS y `Notification.permission`, llamar `Notification.requestPermission()` y usar `PushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
3. Enviar el resultado de `subscription.toJSON()` con CSRF. Guardar sólo el `id` localmente si se necesita optimizar, nunca claves privadas ni datos personales innecesarios.
4. Renovar la suscripción cuando cambie el endpoint; listar y revocar dispositivos desde la cuenta.
5. Al cerrar sesión, ejecutar logout y cancelar/revocar la suscripción local; la expiración automática no cancela avisos por sí sola.
6. El service worker valida `PushMessage v1`, descarta `expiresAt` vencido, usa `tag` para reemplazo y abre `/attendance`; antes de checar revalida sesión y estado.

Mensajes confirmados: `MEAL_START_REMINDER`, `MEAL_RETURN_REMINDER`, `CHECK_OUT_REMINDER` y `TEST`. No hay recordatorio de entrada ni de horas extra. La entrega del proveedor no garantiza lectura ni entrega única; la UI debe comunicar que el aviso puede retrasarse o no llegar.

Dependencias: horarios con comida y settings de recordatorios → estado personal → Push config/suscripción → worker/avisos. Prioridad: **P1** para suscripción y worker; **P2** para pantalla de administración de dispositivos y prueba.

## 12. Componentes, servicios y tipos a retirar o actualizar

| Área | Archivos | Acción |
|---|---|---|
| WhatsApp en alta | `CreateUserModal.tsx`, tests/CSS | Retirar teléfono y textos de WhatsApp; conservar el flujo de alta laboral y añadir hire date/NSS. |
| WhatsApp en perfil | `EmployeeInformation.tsx`, `employeeManagement.ts` | Separar o deprecar teléfono; no usarlo como requisito de asistencia web. Confirmar con backend si queda sólo lectura histórica. |
| Settings WhatsApp | `api/settings.ts`, `useSettings.ts`, `GeneralSettingsTab.tsx`, tests | Eliminar llamada `/api/settings/whatsapp`, tipos de formulario y tarjeta; adaptar snapshot con `whatsapp: null`/legado sin bloquear workforce. |
| Asistencia | `employeeAttendance.ts`, `EmployeePage.tsx`, `presentation/attendance.ts` | Cambiar endpoint, añadir POST, geolocalización, acciones y nuevos estados/movimientos. |
| Historial/correcciones | `EmployeeHistoryPage.tsx`, `AttendanceHistoryPage.tsx`, `AttendanceCorrectionModal.tsx` | Añadir comidas, incidentes, duraciones y presentación segura de movimientos nuevos. |
| Settings de horario | `ScheduleModal.tsx`, `scheduleForm.ts`, `api/schedules.ts` | Añadir comida, preview y summary semanal. |
| Push/PWA | nuevo módulo de API, worker, manifest, hook y UI | Implementar por contrato; no introducir una librería de cliente generada. |
| Contratos locales | tipos importados desde `@checador/contracts` | No duplicar schemas; actualizar consumidores al contrato existente. |

## 13. Confirmado frente a pendiente de aclaración

### Confirmado por backend

- Canal ordinario web, no WhatsApp.
- Fecha laboral y NSS, validación, privacidad y conflicto de unicidad.
- Endpoint personal de estado y mutación con CSRF, UUID de idempotencia y geolocalización.
- Estados/movimientos de comida y límite semanal ordinario.
- Vigencia al día siguiente para horarios/settings laborales.
- Geocerca y autorización de zona decididas por backend.
- Push sólo para EMPLOYEE vinculado, desactivado por defecto, con VAPID público, suscripciones propias y mensajes con expiración.
- Correcciones y reportes existentes permanecen como fuente de verdad backend.

### Requiere coordinación o aclaración antes de implementar

- Si la UI seguirá mostrando teléfonos y su historial sólo como dato legacy o si se retiran del contrato público.
- Diseño final de captura y presentación de hire date/NSS y quién puede editar la fecha.
- Texto/UX para errores específicos de geolocalización y si se ofrece guía para habilitar permisos.
- Iconografía y etiquetas de `ON_MEAL`, `MEAL_START` y `MEAL_END`.
- Política de refresco exacta para `nextStateChangeAt` y visibilidad de recordatorios.
- Estrategia de caché/actualización del service worker y soporte offline de navegación; los movimientos offline no están permitidos.
- Si se expone al trabajador la zona horaria de instalación en un endpoint autorizado; mientras no exista, mantener UTC explícito.
- Columnas exactas de comida y límite en dashboard/reportes, siempre subordinadas a los schemas existentes.

## 14. Plan de implementación por bloques

### Bloque 0 — contrato y limpieza de incompatibilidades (P0)

1. Congelar una matriz de rutas y schemas desde OpenAPI y `@checador/contracts`.
2. Retirar llamadas y UI activas de WhatsApp, sin borrar datos históricos.
3. Corregir `settings` para que `whatsapp: null` no impida mostrar workforce.
4. Añadir fixtures mínimos de `personalState`, movimientos de comida, summary y Push.

### Bloque 1 — trabajador y configuración laboral (P1)

1. Incorporar hire date/NSS a alta, edición, detalle y validaciones.
2. Incorporar comida y resumen al editor de horarios y preview.
3. Incorporar límite semanal, tolerancia de regreso y flags de recordatorios a settings.
4. Mostrar `WEEKLY_ORDINARY_LIMIT_EXCEEDED` con recuperación sin perder datos.

### Bloque 2 — asistencia web compatible (P0)

1. Crear cliente `GET /api/attendance/me/state` y `POST /api/attendance/me/movements`.
2. Implementar ubicación actual, permisos, precisión, bloqueo de doble envío e idempotencia.
3. Añadir `ON_MEAL` y todos los movimientos a presentation y componentes.
4. Integrar recibo, refresco por `nextStateChangeAt` y errores estables.

### Bloque 3 — historial y superficies administrativas (P1)

1. Mostrar comidas original/efectiva, incidentes y duraciones desconocidas.
2. Revisar dashboard, historial, correcciones y reportes para no recalcular reglas.
3. Mantener UTC explícito hasta que backend exponga zona horaria personal autorizada.

### Bloque 4 — PWA y Web Push (P1)

1. Añadir manifest, worker y registro seguro sin cachear datos personales/API.
2. Implementar config, suscripción, renovación, revocación y logout.
3. Procesar mensajes v1, expiración, tags y navegación a `/attendance`.
4. Añadir pantalla accesible de dispositivos y prueba opcional.

### Bloque 5 — visual y QA focalizado (P2)

1. Reutilizar tokens, componentes, iconos y layout existentes.
2. Ajustar responsive, estados vacíos, permisos de navegador y textos en español.
3. Validar sólo los flujos modificados con fixtures y luego contra backend aislado: alta laboral, preview, checado web, comida, errores de zona, Push y logout.

## 15. Criterio de cierre de la auditoría

No se considera compatible el frontend hasta que desaparezcan las llamadas activas a `/api/settings/whatsapp` y los textos que presenten WhatsApp como canal vigente, el trabajador pueda consultar y registrar mediante el contrato `/me`, y los consumidores Zod acepten todos los estados/movimientos nuevos. La PWA y Push pueden desplegarse opcionalmente después, pero nunca deben bloquear la asistencia web básica.

Esta auditoría no modifica el código ni convierte propuestas visuales o de producto en decisiones contractuales.
