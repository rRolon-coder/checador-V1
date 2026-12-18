# Etapa 15D · Fiabilidad del backend

**RELIABLE_WITH_PENDING** para los escenarios ensayados. El despliegue público
sigue en **NO_GO**. La decisión sobre ExcelJS sigue en [15C](DEPENDENCY_SECURITY.md).

## Reproducción

Desde la raíz con Node 24, npm ci, Docker Linux y PostgreSQL 18 Alpine disponible,
ejecutar `npm run test:reliability`. También se puede ejecutar cada bloque por
separado con los scripts siguientes. El agregado invoca los mismos bloques en serie.
Evitar dos ejecuciones simultáneas por la etiqueta local checador-15d:local.

Cada bloque crea su propio contenedor con contraseña aleatoria, puerto dinámico
en loopback, claves efímeras y rol checador_runtime para las operaciones del
backend. Se usa fsync desactivado exclusivamente para poblar estas bases
desechables. No se ensayan pérdidas de alimentación. La restauración usa otro
clúster sin red externa, sin puertos publicados y sin workers. Ante una
interrupción comprobar los contenedores y temporales rel15- del ensayo antes
de retirarlos. Nunca apuntar las pruebas a una instalación existente.

## Resultados observados por bloque

- **test:concurrency** pasó. Una conexión bloquea chain_head y observa en
  pg_stat_activity a cada contendiente antes de liberar la fila. Cinco días
  con reenvíos web, conflicto de coordenadas, permiso frente a salida, regresos,
  comidas, inicio extra, salida duplicada y revisión administrativa concurrente.
  También entradas con claves distintas, dos trabajadores, revocación de zona,
  suspensión, justificación frente a revocación, cierre frente a salida o inicio
  extra en ambos órdenes, rollback SQL, snapshot ZIP durante escritura, checkpoint,
  rotación y rechazo de clave retirada o revocada. Se verifican secuencia, hashes,
  firmas Ed25519 y cabecera. El reenvío simula la pérdida de respuesta desde el
  servicio, sin cortar físicamente la conexión HTTP.
- **test:workers** pasó. Recuperación de leases vencidos con el primer proceso
  detenido en una barrera y fallo tardío tras el segundo intento. Cubre cierre,
  reactivación, checkpoint y envío fake. Se comprobaron cancelación, 404, 410,
  429, 503, reintentos agotados y SIGTERM con salida 0 en Docker en modo test.
  La entrega externa puede repetirse si un proceso muere después de enviar.
- **test:migrations** pasó. Base vacía y prefijos del diario hasta 0009, 0011,
  0014, 0015, 0016 y 0017. Se conserva una versión firmada de horario sin comida
  y su cadena, sin crear periodos extra. Se reaplica el migrador y se comprueban
  privilegios. En 0010 con pendientes, 0011 aborta y conserva los tres grupos de
  bloqueos. Ver [preflight](DEPLOYMENT.md). Son fixtures sintéticos, no copias
  de todas las combinaciones de instalaciones antiguas.
- **test:recovery** pasó con 12 trabajadores durante 90 días sintéticos y casos
  adicionales de jornada abierta, horas extra, tarifa, comidas, intervenciones,
  justificaciones parciales y revocadas, Push pendiente, rotación y checkpoint.
  Se compararon conteos y SHA-256 del contenido ordenado de las tablas public
  y drizzle antes y después de pg_restore. Se probó retención en un directorio
  temporal, rechazo de hash incorrecto, archivo truncado, tipo o clave erróneos
  y destino de identidad ocupado. Se recuperaron configuración, Ed25519 y VAPID.
  Sólo la copia añadió el evento siguiente, checkpoint y ZIP. El origen mantuvo
  su cabecera. El ensayo inicial necesitó agregar una tarifa al fixture y leer
  la clave por stdin una sola vez. El ensayo completo imprimió PASS recovery
  aunque la tubería de PowerShell que agrupaba stderr de Docker devolvió 1.
  Para automatizar usar directamente npm y preservar el código del proceso.

## Correcciones y límites

Los workers comprueban estado RUNNING e intento antes de finalizar o reprogramar.
Un cierre o reactivación que pierde la tarea revierte también su evidencia.
Al ampliar el corte se libera la reserva anterior. El sucesor del checkpoint se
programa antes de completar la tarea para poder recuperar un fallo intermedio.
El servidor comprueba el marcador de esquema antes de arrancar.

Pasaron compilación, tipos y ESLint de backend y contratos, 19 pruebas de
contratos, 47 unitarias y 40 integraciones de integridad y fases 3, 4, 6, 7 y 8.
Tras ajustar la reprogramación se repitieron workers y concurrencia, tipos,
compilación y lint. No se ejecutó el Checkpoint 05.

Pendientes de operación: contrastar siempre la cabecera con una referencia
externa confiable, detener cualquier escritor anterior y bloquear la reapertura
si la copia queda atrás. La prueba local de continuidad no puede detectar por
sí sola eventos posteriores ausentes. Quedan fuera el almacenamiento remoto,
la recuperación ante caída física y la entrega real al navegador.
