# Checado web · fase 10

## Cliente

Usar HTTPS, cookie de sesión (8 h de inactividad), cuenta EMPLOYEE vinculada
y contraseña definitiva. ADMIN adicional no amplía el alcance personal.
El teléfono es opcional. La PWA y las notificaciones se desarrollan aparte.

GET /api/attendance/me/state devuelve PersonalState con availableMovements,
employeeStatus, operationalState, dayStatus, horas programadas UTC, fecha local
y restriction. No consultar en segundo plano para evitar renovar la sesión.
Usar los tipos WebMovement y WebReceipt de @checador/contracts.

POST /api/attendance/me/movements requiere X-CSRF-Token e Idempotency-Key
(UUID nuevo por acción). Ejemplo de cuerpo para una salida temporal

    {"type":"TEMPORARY_EXIT","reason":"Diligencia","location":{"latitude":19.24,"longitude":-103.72,"accuracyMeters":6}}

Para CHECK_IN, TEMPORARY_RETURN y CHECK_OUT omitir reason. Pedir ubicación
actual con alta precisión y maximumAge 0 en cada acción. No encolar sin conexión.
Si se pierde la respuesta, repetir exactamente cuerpo y clave. 201 indica alta,
200 recuperación del folio con estado actualizado. 409 indica conflicto de
estado, zona o reutilización incorrecta. Tras un error consultar el estado.
401 requiere nueva sesión, 403 revisar permisos o CSRF, 429 esperar un minuto.
Máximo 30 solicitudes de registro por cuenta y minuto en el proceso.

## Evidencia

El servidor fija effectiveAt y receivedAt al recibir la acción autenticada.
recordedAt corresponde al registro firmado. Origen EMPLOYEE, actor USER,
data.channel WEB y accuracyMeters decimal en metros con tres decimales.
La precisión es informativa y no amplía el radio. No se certifica presencia.
0010 añade actor_user_id, accuracy_meters y request_hash a attendance_movements.
Las filas anteriores conservan sus valores y quedan con los campos nuevos nulos.

## Retirada en instalaciones existentes

Drizzle aplica 0010 y 0011 en la misma ejecución. Antes de migrar, ensayar en
una copia aislada, validar el cliente y las cuentas vinculadas, detener recepción,
vaciar las colas y detener el servicio. Revisar inbox distinto de COMPLETED,
outbox PENDING o RUNNING y jobs WHATSAPP. Si existen, resolverlos en la versión
anterior antes de continuar. Hacer y verificar respaldo cifrado según OPERATIONS.
0011 elimina conversaciones, inbox, outbox y tipos exclusivos. Los mensajes
operativos, incluidas confirmaciones fallidas, sólo quedan en el respaldo.
Se mantienen configuraciones históricas de solo lectura para historial y ZIP,
vinculaciones telefónicas y evidencia. Retirar credenciales y suscripciones Meta
por separado. Validar salud, historial y extracción antes de abrir el servicio.
Si hubo nuevas firmas, detener escrituras y reconciliar la cadena antes de
cualquier recuperación. No restaurar automáticamente una copia anterior.
