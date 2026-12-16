# Fase 11 · Horarios y comida

ADMIN configura en POST /api/settings/workforce el límite ordinario semanal
weeklyOrdinaryLimitMinutes (2880 inicial) y mealReturnToleranceMinutes (0 inicial).
Vigencia al día siguiente. Una reducción incompatible devuelve 409
WEEKLY_ORDINARY_LIMIT_EXCEEDED y los horarios afectados. Corregir o desactivar
antes de reducir. Se conserva la vigencia histórica de cada versión.

POST /api/schedules/preview recibe el mismo nombre y siete días que el alta,
con sesión ADMIN y CSRF. Usar ?version=true para revisar una versión de mañana.
Devuelve el resumen sin guardar. Cada versión incluye summary con restWeekdays
(lunes 1), restDayCount, workdayCount, weeklyGrossMinutes, weeklyMealMinutes,
weeklyOrdinaryMinutes, weeklyLimitMinutes y exceedsWeeklyLimit.
El tiempo ordinario excluye toda la comida programada. Ejemplo de un día

    {"weekday":1,"isWorkday":true,"startTime":"09:00","endTime":"18:00","mealStartTime":"14:00","mealEndTime":"15:00"}

Ambas horas opcionales en HH:mm, estrictamente dentro de jornada. En descanso
omitir o usar null. Los horarios históricos sin ambas horas carecen de comida.

GET /api/attendance/me/state incorpora meal y nextStateChangeAt. Actualizar al
llegar ese instante y tras cada movimiento. Usar availableMovements. Enviar
MEAL_START o MEAL_END a POST /api/attendance/me/movements con ubicación,
CSRF y UUID como en [checado web](CHECADO_WEB.md). Sin motivo. Una comida por
día desde WORKING, en [inicio, fin). ON_MEAL permite volver antes o después
y terminar la jornada. Un permiso requiere regreso previo. No se prolonga
el intervalo por iniciar tarde. El backend firma ATTENDANCE_MEAL_START y
ATTENDANCE_MEAL_END con las referencias históricas de la jornada.

El historial expone originalMeal y effectiveMeal en el listado y meal dentro
de cada vista del detalle. MEAL_NOT_TAKEN indica falta de registro,
MEAL_RETURN_LATE exceso de tolerancia y MEAL_RETURN_MISSING cierre sin regreso.
MEAL_PARTIAL_OVERLAP exige revisión y deja deductibleMinutes y netMinutes
en null. Con cobertura total se descuenta todo el periodo aunque falten checadas.
Sin coincidencia se descuentan cero minutos. Duraciones finales desconocidas
sin salida. Los permisos coincidentes se excluyen una sola vez. Una justificación
conserva los hechos y las correcciones recalculan la vista efectiva.
Las duraciones son informativas, sin cálculos de nómina.

Migraciones 0012 a 0014. Columnas opcionales de schedule_version_days y
settings_versions, valores nuevos de movimiento y estado, e índice parcial
único por jornada y tipo de comida. No actualizar versiones firmadas antiguas.
