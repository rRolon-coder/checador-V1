# Checkpoint 04 · Backend operativo

17 de diciembre de 2026 · master b4b461b, incluye 8526a62. PostgreSQL 18 Alpine aislado, claves efímeras, cuentas ficticias. Sin Meta, PWA real ni despliegue público.

## Dictamen

- **Backend READY_WITH_PENDING**. La operación central pasó las pruebas ejecutadas. La cobertura parcial impide declarar el cierre sin reservas.
- **Integración y piloto READY_WITH_PENDING**. Puede comenzar la integración controlada. Antes de usar datos de trabajadores, comprobar dispositivos físicos, aclarar las justificaciones y completar las pruebas pendientes de concurrencia y recuperación.
- **Publicación NO_GO**. Requiere resolver o aceptar formalmente riesgos de dependencias, validar el cliente, infraestructura, recuperación completa y controles operativos.

## Evidencia de esta ejecución

| Comprobación | Resultado |
|---|---|
| npm run typecheck y build en @checador/contracts y @checador/backend | Correctos, incluye tipos de integración |
| ESLint y git diff --check | Sin diagnósticos finales. Se corrigieron dos avisos en la prueba nueva |
| npm test por workspace | Contratos 19 en 1.50 s, backend 38 en 5.84 s |
| Vitest integration serial con bases distintas | 19 pasaron en la primera tanda de 63.56 s. Falló la creación de tres bases por inicio de PostgreSQL. Tras esperar pg_isready TCP, auth 12, integrity 10 y phase3 9 pasaron en 25.24 s. Total 50, ninguna pendiente por omisión |
| Caso adicional checkpoint04 | 1 aprobado en 39.02 s. Total combinado 108 pruebas distintas |
| Migraciones | Instalaciones limpias hasta 0016 y migración independiente en imagen tools. Falta simular actualización desde instalación con datos previos a 0011 |
| Contratos | Comparación en memoria con Express de desarrollo, 90 pares método/ruta en ambos lados sin diferencias, incluyendo OpenAPI. Sin ruta WhatsApp activa. No demuestra equivalencia campo a campo |

Para reproducir la prueba adicional desde apps/backend, definir TEST_CP04_DATABASE_URL apuntando exclusivamente a una base nueva y vacía con nombre terminado en _test, migraciones permitidas y sin usuarios reales. Ejecutar npx vitest run integration/checkpoint04.integration.test.ts --hookTimeout=60000. La prueba escribe datos sintéticos y debe ejecutarse en un clúster desechable. No reutilizar la base. Las suites de integración usan sus propias variables TEST_DATABASE_URL, TEST_INTEGRITY_DATABASE_URL y TEST_PHASE{3,4,6,7,8}_DATABASE_URL.

## Asistencia y cálculos

La prueba nueva configura horario, zona y trabajador por servicios. Usa sesiones HTTP de administrador y empleado, cambio de contraseña, autorización, tarifa y nueve movimientos con CSRF, UUID y ubicación. Jornada 09–18, entrada 09:10, permiso 11–11:20, comida programada 14–15 y registrada 14:15–15, inicio extra 18:05, permiso 19–19:15 y salida 20:00. El reloj de aplicación fue simulado.

Coincidieron los valores esperados y observados del reporte económico. Bruta 650 min, comida real 45, descuento 60, ordinaria neta 450, extraordinaria neta 100, total 550, importe 166.67 MXN a 100 MXN/h. Estadísticas confirmó los tres netos. Historial respondió 200. Se generaron los nueve XLSX y PDF comprobando tamaño, sin cotejar cada celda o texto. Se generó ZIP con identidad de auditor mediante el servicio. El reloj volvió al presente antes del ZIP y por tanto no se demostró la presencia de esa jornada futura en sus reportes.

Las suites existentes comprobaron por separado autenticación y restricciones por perfil, roles, calendario histórico, geocercas, idempotencia concurrente de entrada, cierre sin salida ficticia, permisos, comida web, recordatorios fake y reintento tras 503, horas extra y autocierre, cuatro intervenciones, acceso suspendido e inactivo, rollback, firmas, rotación, checkpoints, inmutabilidad, segmentos, hashes de archivos y firma de manifiesto formato 2. No se aplicaron las cuatro intervenciones al mismo caso numérico. No se certifica la ubicación física.

## Capacidad orientativa

Un proceso Vitest local con 12 fichas, un trabajador con movimientos y 365 días de calendario simulado. Estadísticas 15.09 s, preparación de 4380 filas 2.63 s, XLSX 727232 bytes en 2.84 s y PDF 6875303 bytes en 3.78 s. Mayor RSS muestreado 528568320 bytes, incluye el proceso de pruebas. El primer tiempo incluye preparación previa a la consulta dentro del bloque medido. No equivale a 12 expedientes completos durante un año. Repetir con datos densos, ZIP anual y carga concurrente antes de dimensionar el VPS.

## Producción y recuperación

Docker build de production y tools, compose config y caddy validate correctos. Caddy avisó de formato. Se mantuvo sin servicio público. El secreto de sesión inicial del ensayo de 48 bytes fue rechazado según diseño. Con 32 bytes hexadecimales, backend healthy, UID/GID 1000, reinicio y GET /api/health/live y ready 200, /api/openapi.json 404. PostgreSQL y backend sin puertos publicados en Compose. Push desactivado. Se detuvieron los contenedores. No se midió drenado de trabajos en curso. Quedaron recursos locales de prueba detenidos y material sintético en el temporal cp04ebf452e1. No utilizar sus secretos ni reproducir esa disposición temporal para custodia real.

recovery.mjs backup y restore funcionaron con pg_dump, AES-256-GCM, hash y pg_restore sin red. Coincidió el identificador c0476dcb-801a-430f-b3cb-0b2367ff8e44. En esa restauración se firmó un evento de prueba y se repitió el ciclo. El evento 2 enlazó con el hash 7299b5c9b3d4cc188f40e70f688003f8cb2a5d5370129f03347fdbf38c6954aa del evento 1 con la misma clave y rol de ejecución. Ramas de ensayo detenidas. No reanudar copias reales sin reconciliación. Falta cotejar un respaldo poblado con jornadas, intervenciones, tarifas, suscripciones, tareas y checkpoints y ensayar la recuperación separada de identidad y VAPID.

## Seguridad y prioridades

npm audit --omit=dev confirmó 8 avisos, 2 altos y 6 moderados. Persisten los tres problemas raíz del [Checkpoint 03](CHECKPOINT_03.md), cuya evaluación de alcance se reutiliza. No se aplicó la degradación incompatible de ExcelJS a 1.7.0.

| Ruta desde ExcelJS 4.4.0 | Riesgo y condición | Mitigación |
|---|---|---|
| unzipper ≤0.12.4, GHSA-2756-j7rr-9464 | Alto al extraer archivos no confiables a disco | Mantener exportaciones en memoria y evaluar ≥0.12.5 |
| archiver → archiver-utils o zip-stream → archiver-utils, también unzipper → fstream → rimraf, glob ≤14.0.5, GHSA-c6wh-w8c3-cv3g | Moderado con exclusiones absolutas y llaves en ruta base | Lista explícita de archivos y evaluar árbol compatible con glob ≥14.0.6 |
| uuid <11.1.1, GHSA-w5hq-g745-h8pq | Moderado en v3/v5/v6 con buffer externo | Mantener v4 y randomUUID, evaluar ≥11.1.1 |

- **Bloqueante de publicación**. Sin aceptación formal ni actualización compatible comprobada. La generación saliente reduce exposición según CP03. Reevaluar al introducir importaciones. Verificar secretos en capas y logs y restricciones de producción con VAPID habilitado.
- **Pendiente funcional**. En ReportService el indicador justified es diario y puede ser verdadero por una sola intervención. No inferir que todas las incidencias estén resueltas. Pendiente caso de varias incidencias con justificación individual y decisión de granularidad. No se cambió el modelo.
- **Pendiente de validación**. Completar carreras entre cierre, corrección, inicio extraordinario y segunda comida, saldo tras correcciones y cambio de semana, avisos extraordinarios y recuperación de tareas tras reinicio. Revisar interpretación de métricas desconocidas y saldos por periodo. Probar migración histórica y restauración poblada antes de actualizar instalaciones.
- **Mejora**. Perfilar estadísticas anuales y exportaciones antes de fijar límites de capacidad.
- **Externo**. HTTPS, permisos GPS, suscripciones y notificaciones en dispositivos reales, validación con frontend, VPS y DNS, copias remotas programadas, alertas y ensayo de reconciliación. Meta dejó de ser requisito.

Sin cambios de negocio ni correcciones sobre datos reales. La evidencia de CP03 no acredita la integración actual con la PWA.
