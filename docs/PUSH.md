# Fase 12 · Web Push

## Activación

Aplicar 0015_push_reminders mediante npm run db:migrate. La migración incorpora
push_subscriptions, push_deliveries y los tipos PUSH_REMINDER y PUSH_DELIVERY
en jobs. La configuración queda en el contenido firmado de settings_versions.
En desarrollo usar PUSH_ENABLED=true, PUSH_PROVIDER=fake y JOB_SCHEDULER_ENABLED=true.
El fake acepta suscripciones con formato real, no llama a servicios externos y
no necesita VAPID. GET /api/push/config devuelve publicKey nula en ese caso.
Ejecutar npm run test:phase4 con TEST_PHASE4_DATABASE_URL de una base aislada
terminada en _test para simular los tres avisos con reloj controlado.

Para el proveedor web definir PUSH_VAPID_PRIVATE_KEY_PATH absoluto fuera del
repositorio en apps/backend/.env. Crear antes su directorio privado. Ejecutar
npm run push:keys:generate una sola vez. Copiar PUSH_VAPID_PUBLIC_KEY de la salida,
definir PUSH_VAPID_SUBJECT=mailto:contacto@empresa.example con un correo operativo
y activar PUSH_PROVIDER=web. En Windows restringir la ACL al operador y servicio.
En Linux dar lectura solo al usuario del backend. Las claves P-256 son independientes
de las de asistencia. Guardar copia cifrada separada. Si se cambia el par, detener
envíos, revocar suscripciones antiguas, reiniciar y volver a suscribir los clientes
con la clave nueva. No regenerarlo al desplegar.

Producción usa siempre web. Con PUSH_ENABLED=true añadir el segundo archivo a
todos los comandos del despliegue, por ejemplo

    docker compose --env-file /etc/checador/production.env -f compose.production.yaml -f compose.push.yaml config -q

La ruta del host se monta en /run/vapid.key solo lectura. Mantener PUSH_ENABLED=false
en restauraciones y pruebas aisladas. El worker consulta cada 10 s, espera hasta
10 s por solicitud y admite cinco intentos con esperas 15/30/60/120 s. Ajustes
PUSH_POLL_INTERVAL_MS, PUSH_REQUEST_TIMEOUT_MS y PUSH_MAX_ATTEMPTS.
Consultar solo metadatos operativos

    SELECT status, last_error_code, count(*) FROM push_deliveries GROUP BY 1,2;
    SELECT kind,state,count(*) FROM jobs WHERE kind LIKE 'PUSH_%' GROUP BY 1,2;

ACCEPTED indica aceptación del proveedor. No garantiza lectura ni entrega única.
Un fallo tras aceptar puede causar reenvío. Las respuestas 404 y 410 revocan el
destino. Mantener endpoints, claves auth, cookies y respaldos fuera de logs.

## Contrato para frontend

Cuenta EMPLOYEE vinculada, sesión con cookies y X-CSRF-Token en mutaciones.
GET /api/push/config devuelve enabled y publicKey. En HTTPS y tras pulsar Activar,
pedir permiso y usar PushManager.subscribe con userVisibleOnly y la clave pública.
En iOS/iPadOS 16.4 o posterior instalar en pantalla de inicio. Si falta permiso
o compatibilidad, la asistencia y los botones de la aplicación siguen funcionando.

POST /api/push/subscriptions recibe PushSubscription.toJSON() con expirationTime
nulo o en milisegundos y deviceLabel opcional. Ejemplo estructural

    {"endpoint":"https://fcm.googleapis.com/fcm/send/example","expirationTime":null,"keys":{"p256dh":"<base64url>","auth":"<base64url>"},"deviceLabel":"Teléfono"}

El 201 devuelve PushDevice. Guardar su id localmente. Renovar al cambiar la
suscripción. Se admiten fcm.googleapis.com, updates.push.services.mozilla.com,
web.push.apple.com y wns2-pn1p.notify.windows.com. Validar otros hosts antes de
ampliar esta lista. GET /api/push/subscriptions lista dispositivos propios activos.
DELETE /api/push/subscriptions/{id} revoca uno. POST /api/push/subscriptions/{id}/test
encola un aviso fijo (202, uno por minuto y cuenta). Contratos en @checador/contracts
y especificación de desarrollo /api/openapi.json.

El navegador conserva una cookie HttpOnly push_browser para revocar al cerrar
sesión o cambiar de cuenta. La caducidad automática de sesión no cancela avisos.
Al salir, ejecutar logout antes de borrar cookies y cancelar también la suscripción
local. Si se perdió la cookie y hay conflicto, anular la suscripción del navegador
y crear otra. La cuenta puede revocar otros dispositivos.

Service Worker recibe PushMessage v1 con type, title, body, tag, expiresAt UTC
y url /attendance. Descartar caducados, usar tag para reemplazo y abrir la ruta
interna al pulsar. Revalidar sesión y consultar estado personal antes de checar.
Nunca pedir ubicación en segundo plano. El frontend se entrega por separado.

## Reglas

POST /api/settings/workforce admite mealStartReminderEnabled, mealReturnReminderEnabled,
checkOutReminderEnabled (true), mealReturnReminderMinutes (5) y checkOutReminderMinutes
(10). Anticipaciones enteras de 1 a 60. Vigencia laboral al día siguiente.
Cada jornada conserva su versión. MEAL_START_REMINDER al inicio para ACTIVE
trabajando sin comida previa, válido hasta cinco minutos o el fin de comida.
MEAL_RETURN_REMINDER durante ON_MEAL hasta el fin fijo. CHECK_OUT_REMINDER
hasta la salida programada con jornada abierta, incluso en permiso o comida.
No hay aviso de entrada ni de horas extra. Los trabajos se recuperan al iniciar
y se revalidan antes de enviar. La disponibilidad de la red y el sistema operativo
pueden retrasar o impedir la presentación.
