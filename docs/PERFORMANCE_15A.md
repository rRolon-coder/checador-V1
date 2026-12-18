# Etapa 15A · Rendimiento del backend

**OPTIMIZED_WITH_PENDING**. Referencia c785994. Windows, Node 24.24.0, PostgreSQL 18 Alpine desechable en Docker local con fsync desactivado exclusivamente para datos sintéticos. Sin cambios de contratos, índices ni dependencias.

## Resultados

Milisegundos por servicio en el mismo conjunto de datos. Una ejecución de calentamiento y cinco medidas. Las columnas temporales indican mínimo / mediana / máximo. No sumar tiempos SQL de consultas paralelas al tiempo de pared.

| Servicio | Antes | Después | Consultas antes → después | Objetivo mediana |
|---|---|---|---|---|
| Operativo | 27/33/37 | 21/25/41 | 15 → 15 | 300 |
| Estado personal | 16/17/18 | 15/16/16 | 13 → 13 | 200 |
| Historial de 20 días | 73/73/119 | 23/25/28 | 362 → 16 | 300 |
| Estadísticas 30 días | 127/138/152 | 43/47/52 | 13 → 13 | 500 |
| Estadísticas 365 días | 4761/4921/5170 | 348/381/441 | 13 → 13 | 2000 |
| Asistencia 4380 filas | 1050/1087/1122 | 358/373/475 | 15 → 15 | 1000 |
| Resumen semanal | 15834/18032/19894 | 323/328/353 | 15 → 15 | 2000 |
| Estimaciones sin periodos | 931/1038/1065 | 277/286/300 | 17 → 16 | 2000 |
| XLSX desde filas | 933/988/1015 | 625/639/677 | 0 | 5000 |
| PDF desde filas | 2293/2316/2323 | 2371/2389/2411 | 0 | 8000 |

El resumen semanal evita filtrar todas las filas por día. El calendario reutiliza fechas e instantes por solicitud, busca versiones en colecciones ordenadas y acumula consumos desde el lunes antes de filtrar. Las series agrupan una vez. El historial recupera movimientos en lote y comparte la resolución de incidencias. En páginas dispersas aún se consultan datos del intervalo intermedio. El ZIP comparte el conjunto por vista y segmento (dos cargas en lugar de cinco).

EXPLAIN ANALYZE BUFFERS de la unión anual de jornadas y movimientos ordenados por hora, registro e ID dio 13.085 ms, hash join y quicksort en memoria (1081 kB). La lectura abarca todas las filas. No justificó un índice adicional. La última muestra anual de estadísticas acumuló 141 ms de cliente SQL y 3 ms de serialización JSON. No se aisló CPU de Node.

ExcelJS escribe filas progresivamente. XLSX pasó de 757493 a 1083969 bytes. RSS tras Excel de 887 a 403 MiB y heap de 583 a 73 MiB. Son muestras del proceso, no picos. PDF conservó 11896600 bytes y tardó 73 ms adicionales en la mediana. Ambos ceden ejecución entre lotes. Bajo estadísticas y ambas exportaciones simultáneas, 12 clientes de servicio con 10 lecturas cada uno pasaron de p95 de 1559.8 ms con lotes grandes a 652.6 y 687.3 ms en dos ensayos con lotes de 16 filas Excel y 4 PDF. Máximo final 694.2 ms. Sin errores de lectura.

## Reproducción

Desde la raíz compilar con npm run build -w @checador/contracts -w @checador/backend. Desde apps/backend usar Node con bench/performance.mjs. Para comparar revisiones conservar el mismo script fuera de los cambios de compilación y recompilar cada versión antes de medir.

1. Crear una base local vacía perf15_test en un clúster desechable. Definir PERF_DATABASE_URL con host 127.0.0.1 y PERF_REFERENCE con ruta local nueva fuera de Git.
2. Ejecutar node bench/performance.mjs seed una sola vez. WORKERS y DAYS predeterminados 12 y 365. Mantener iguales en cada medición. Fechas desde 2030-01-07, escenario determinista por índice con UUID y clave aleatorios. Requiere fecha de inicialización anterior al periodo.
3. Con el build base ejecutar node bench/performance.mjs before. Tras recompilar ejecutar node bench/performance.mjs after sin regenerar registros. Luego node bench/performance.mjs load. El script imprime consultas y tiempo SQL acumulado de la última muestra, tiempos ordenados, tamaño, serialización, RSS y heap en MiB. El modo load requiere 12 trabajadores.
4. Utilizar una instalación nueva y otra referencia para cambiar de tamaño. Nunca ejecutar sobre una instalación operativa.

## Equivalencia y límites

3631 jornadas y 14862 movimientos firmados, descansos, faltas de registro, permisos, comidas y correcciones. Coincidieron 26 hashes de JSON sin generatedAt, incluidos los nueve reportes en ambas vistas durante 30 días. El escenario económico anual está vacío. Las pruebas de integración cubren aparte importes, cierres, revocaciones y firma del ZIP. No se cotejó cada celda o texto exportado.

19 pruebas de contratos, 38 unitarias y 22 de integración (4, 6, 7, 8 y CP04). Tras cambiar a escritura progresiva se repitieron 10 de esas integraciones. El último ajuste de tamaño de lote se midió con el benchmark. Sin auditoría de dependencias ni cambios al frontend.

Pendientes de medición: 30 trabajadores, ZIP anual firmado, tarifas y autorizaciones cambiantes a escala, latencia HTTP completa, escrituras y workers concurrentes, retraso del bucle y memoria tras reposo. Los tiempos de desarrollo no constituyen garantías para el VPS.
