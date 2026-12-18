# Fase 13 · Horas extraordinarias

## Puesta en marcha

Aplicar 0016_overtime con npm run db:migrate tras respaldo. No requiere
variables nuevas. Inicialmente nadie está autorizado, el máximo semanal es
nulo y no existe tarifa. Con sesión ADMIN y X-CSRF-Token:

1. POST /api/settings/workforce con la configuración laboral habitual y
   weeklyOvertimeLimitMinutes (1 a 1680, por ejemplo 480), overtimeStartWindowMinutes
   (15), overtimeAvailableReminderMinutes y overtimeLimitReminderMinutes (10 cada
   uno, intervalos de 1 a 60), overtimeAvailableReminderEnabled y
   overtimeLimitReminderEnabled (true). Los valores entre paréntesis son iniciales
   salvo el ejemplo del máximo. Cambios desde el siguiente día local.
2. POST /api/settings/overtime-rate con {"currency":"MXN","hourlyRate":"100.00"}.
   La tarifa positiva tiene dos decimales y rige desde mañana. GET en la misma
   ruta devuelve la vigente o null. GET /api/settings/overtime-rate/history
   incluye las programadas. Acceso exclusivo ADMIN.
3. PUT /api/employees/{id}/overtime/authorization con {"overtimeEnabled":true}.
   El cambio es inmediato y respeta periodos ya iniciados. ADMIN y AUDITOR
   pueden leer GET /api/employees/{id}/overtime/authorization/history y
   GET /api/employees/{id}/overtime.

## Cliente EMPLOYEE

Consultar GET /api/attendance/me/state. Usar availableMovements y nextStateChangeAt.
Si se ofrece OVERTIME_START, POST /api/attendance/me/movements con el mismo
CSRF, Idempotency-Key y ubicación de las demás checadas, por ejemplo

    {"type":"OVERTIME_START","location":{"latitude":19.24,"longitude":-103.72,"accuracyMeters":5}}

Se exige WORKING, ACTIVE, saldo, tarifa y autorización. Ventana desde la salida
programada inclusive hasta el fin de ventana exclusivo. Un único inicio por
jornada. CHECK_OUT finaliza el periodo. Retardos y entradas tempranas no alteran
el saldo. La clasificación ordinaria AFTER_SCHEDULE se conserva.
GET /api/attendance/me/overtime devuelve saldo y disponibilidad.
GET /api/attendance/me/overtime/history devuelve periodos efectivos propios.

## Consultas

ADMIN y AUDITOR tienen GET /api/overtime/balances, /api/overtime/periods y
/api/overtime/periods/{id}. Solo ADMIN tiene GET /api/overtime/estimates.
Paginación page y pageSize, filtro employeeId en colecciones administrativas.
Para periodos también from y to locales inclusivos y status ACTIVE, COMPLETED,
AUTO_CLOSED o INCOMPLETE. Las consultas usan la proyección efectiva después de
intervenciones. Los registros originales se conservan en el historial de asistencia.

## Cálculos y evidencia

Semana desde lunes local. Límite fijo al iniciar según mínimo de 240 minutos,
saldo semanal y minutos completos hasta medianoche. Los permisos se excluyen
sin prórroga. Si falta el regreso se excluye hasta el final del periodo.
Truncar una vez a minutos completos y redondear a centavos por jornada.
Importes informativos, sin liquidación de nómina. Los periodos activos muestran
un cálculo provisional. Un periodo corregido sin salida ni cierre automático
queda INCOMPLETE, con cero minutos reconocidos hasta su revisión.

El cierre automático conserva el acumulado, marca la jornada INCOMPLETE y firma
OVERTIME_AUTO_CLOSED sin fabricar CHECK_OUT. Posibles incidencias adicionales:
OVERTIME_RETURN_MISSING, OVERTIME_WEEKLY_EXCESS, OVERTIME_EXIT_MISSING y
OVERTIME_AUTHORIZATION_CONFLICT. Revisar los excesos y los olvidos de salida.

La autorización firmada OVERTIME_AUTHORIZATION_CHANGED queda en
employee_overtime_authorization_versions. ATTENDANCE_OVERTIME_START referencia
autorización y compromiso económico. attendance_overtime_periods conserva la
proyección ordinaria y el límite original. OVERTIME_RATE_CHANGED referencia
el hash HISTORICAL_VERSION_V1 de OVERTIME_RATE con UUID, fecha de vigencia y
contenido {currency,hourlyRate,nonce}. El nonce privado aleatorio de 32 bytes
en hexadecimal y los centavos se conservan en overtime_rate_versions. El ZIP
incluye la referencia y excluye el material económico privado.

Web Push usa OVERTIME_AVAILABLE en lugar del aviso ordinario cuando corresponde,
OVERTIME_LIMIT_WARNING y OVERTIME_LIMIT_REACHED (caduca a los 15 minutos).
La entrega requiere la configuración de PUSH.md y autorización del dispositivo.
