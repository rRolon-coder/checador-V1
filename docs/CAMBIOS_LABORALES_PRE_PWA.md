# Cambios laborales planteados antes de retirar WhatsApp

**Documento de trabajo para comparar el flujo anterior con la futura PWA.**
Describe las peticiones que surgieron cuando todavía se contemplaba checar por
WhatsApp. La última sección recoge por separado las confirmaciones posteriores.
No sustituye [los requisitos vigentes](REQUIREMENTS.md) ni implica que los cambios
estén implementados.

## 1. Punto de partida

El horario semanal ya distingue días laborables y descansos. Cada día laborable
tiene una entrada y una salida programadas. El trabajador recibe un horario
mediante una asignación con vigencia histórica. El calendario de reportes ya
distingue descanso y día laborable sin registro.

El motor admite entrada, salida temporal con motivo, regreso y salida definitiva.
Una salida después del fin programado se clasifica como posterior. Al llegar al
fin programado más la gracia configurada, con límite en la siguiente medianoche
local, una jornada abierta se cierra como incompleta sin inventar una salida.
La gracia permite registrar la salida y actualmente no genera horas extra.

## 2. Peticiones anteriores al cambio de canal

| Tema | Petición | Dónde se administra |
| --- | --- | --- |
| Descansos | Mostrar qué días se descansa y cuántos son según el horario seleccionado. | Se deriva del horario semanal. |
| Jornada ordinaria | Impedir guardar horarios que superen el máximo semanal configurado. | Configuración global del administrador. |
| Comida | Definir el periodo de comida por horario, compartido por los trabajadores asignados. | Horario semanal. |
| Autorización de horas extra | Habilitar o deshabilitar la posibilidad de hacer horas extra mediante una casilla. | Ficha laboral de cada trabajador. |
| Tope diario | Limitar a cuatro horas extra por día como máximo propuesto para el producto. | Regla diaria, sujeta también al saldo semanal. |
| Tope semanal | El administrador debe indicar el máximo de horas extra por semana. | Configuración global con consumo individual. |
| Tarifa | Registrar un importe común por hora extra. | Configuración global, sin implementar nómina. |
| Recordatorio | Avisar al trabajador habilitado antes de terminar su horario ordinario si la jornada sigue abierta. | Antes se contemplaba el envío por WhatsApp. |

Los dos máximos semanales son independientes. El primero valida la plantilla de
horario. El segundo limita el tiempo extraordinario de cada trabajador. La tarifa
global y el máximo ordinario semanal fueron peticiones expresas de la empresa.

## 3. Cómo habría funcionado con WhatsApp

Ejemplo con salida ordinaria a las 18:00. Los horarios del ejemplo son ilustrativos.

1. El administrador habilita horas extra para el trabajador y configura el límite
   semanal y la tarifa común.
2. Poco antes de las 18:00, si la jornada sigue abierta, el sistema envía un
   recordatorio por WhatsApp. El objetivo es evitar que un olvido se interprete
   como tiempo extraordinario. Se contemplaba responder dentro de la ventana de
   conversación disponible.
3. A las 18:00 el trabajador habilitado puede continuar en la misma jornada.
   No necesita registrar una salida y una segunda entrada. El cierre ordinario
   por gracia tendría que adaptarse para permitir la extensión autorizada.
4. El trabajador registra su salida definitiva por el mismo canal y con las
   mismas comprobaciones de zona. Si sale a las 19:15, se conservan las 19:15
   como hora real y se identifican 75 minutos posteriores al horario.
5. Se pidió mostrar una salida en horas extra cuando corresponda. Como propuesta
   técnica, conservar la clasificación de puntualidad y añadir por separado el
   tiempo extraordinario reconocido. Así se pueden distinguir una salida posterior
   sin autorización y una extensión autorizada.

Para quien tenga la casilla desactivada se propone conservar el cierre actual.
Un recordatorio enviado, una jornada abierta o una salida olvidada no bastan
para determinar cuánto tiempo se trabajó. Si falta la salida, la duración queda
desconocida hasta que exista una intervención administrativa respaldada.

### Ejemplo de límite semanal

Si el máximo configurado fuera de 8 horas y el trabajador ya hubiera acumulado
7 h 30 min, quedarían 30 minutos disponibles aunque el máximo diario fuera de
4 horas. Si registra una salida 45 minutos después del fin ordinario, se propone
conservar la hora real y señalar los 15 minutos excedentes para revisión.
Queda por acordar cómo reconocerlos y cuándo cerrar si nunca registra la salida.

## 4. Decisiones que quedaban abiertas

| Punto | Qué falta definir |
| --- | --- |
| Descansos | Dónde mostrar el resumen semanal. En una consulta histórica debe usarse la asignación de cada fecha. Un día sin horario asignado no equivale a descanso. |
| Máximo ordinario | Qué hacer con horarios vigentes o programados si el administrador reduce el máximo. Se propone avisar y conservar el historial. |
| Comida | En ese momento todavía se discutía si computaba y si exigía checadas. Ambas preguntas se resolvieron después. |
| Horas extra | Inicio de la semana, tratamiento de retardos, permisos, comida y correcciones que cambien el saldo. |
| Cierre | Hora de corte para habilitados, tratamiento del saldo agotado y de una salida olvidada. Mantener el límite del día local y evitar salidas ficticias. |
| Avisos | Anticipación exacta, tratamiento de quien está en permiso y comportamiento si ya agotó su saldo. |
| Tarifa | Moneda, redondeo, prorrateo por minuto y si se mostrará un importe estimado. Validar las reglas laborales aplicables antes de usar importes o topes para pagos. |

## 5. Confirmaciones posteriores y comparación con la PWA

Al decidir retirar WhatsApp se confirmó que **la comida se excluye del cómputo
ordinario y requiere dos checadas con ubicación**, una al salir y otra al volver.
La aplicación avisará al comenzar el periodo y poco antes de terminar. Ofrecerá
los botones de inicio y regreso según el estado de la jornada.

Por ejemplo, de lunes a viernes de 09:00 a 18:00 con comida de 14:00 a 15:00,
el horario suma 45 horas de presencia programada, 5 de comida y **40 horas
ordinarias semanales**. Los descansos son sábado y domingo. Con un máximo
ordinario de 40 horas, el horario cumple. Este cálculo sirve para validar el
horario. Para determinar la duración real de una comida hacen falta sus registros.

| Responsabilidad | Antes, con WhatsApp | Después, con PWA |
| --- | --- | --- |
| Identificar al trabajador | Número vinculado a la conversación. | Resolver la vinculación entre sesión web y trabajador. |
| Registrar movimientos | Menú del bot y ubicación compartida. | Botón de la aplicación y ubicación solicitada al navegador en cada movimiento. |
| Recordar la salida | Mensaje previo al fin del horario. | Conservar la regla de aviso y definir entrega, permisos y alternativa si no llega la notificación. |
| Registrar comida | Flujo todavía sin definir. | Inicio y regreso obligatorios, con avisos y ubicación. |
| Aplicar reglas laborales | Motor de asistencia del backend. | Conservar horarios, zonas, límites, historial y evidencia independiente del canal. |

Para la siguiente revisión quedan por definir la comida iniciada tarde, el
regreso anticipado u omitido y si el aviso de regreso depende del horario fijo
o de la hora real de inicio. También habrá que distinguir comida de permiso
temporal en historial, correcciones y reportes para evitar descontar dos veces
el mismo intervalo.

Se propone versionar los nuevos parámetros y la autorización individual para
que los cambios posteriores no reinterpreten jornadas anteriores. La retirada
del canal debe preservar las checadas y evidencias históricas de WhatsApp.
