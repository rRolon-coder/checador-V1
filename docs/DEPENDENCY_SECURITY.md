# 15C · Seguridad de dependencias

**DECISION_REQUIRED** · 17 de diciembre de 2026, base 5deeefe. El árbol de producción sigue pendiente de remediación o aceptación formal. No se autorizó una sustitución. Sin cambios en el lockfile, algoritmos de firma ni contratos.

## Inventario de producción

Node 24.24.0. Tanto npm audit --omit=dev en la raíz como npm run security:audit para backend y contratos devolvieron 8 paquetes afectados, 2 altos y 6 moderados. La imagen production construida sin caché mediante npm ci confirmó la presencia de ExcelJS y las tres dependencias raíz. Los avisos propagados no representan ocho fallos independientes.

| Paquete instalado | Severidad npm | Ruta desde backend | Aviso |
|---|---|---|---|
| exceljs 4.4.0 | Alta | directa, E | U, G, V |
| unzipper 0.10.14 | Alta | E → unzipper | U |
| archiver 5.3.2 | Moderada | E → archiver | G |
| archiver-utils 2.1.0 y 3.0.4 | Moderada | E → archiver, directamente y vía zip-stream | G |
| zip-stream 4.1.1 | Moderada | E → archiver → zip-stream | G |
| rimraf 2.7.1 | Moderada | E → unzipper → fstream 1.0.12 → rimraf | G |
| glob 7.2.3 | Moderada | ambas rutas de archiver-utils y rimraf | G |
| uuid 8.3.2 | Moderada | E → uuid | V |

- [U · GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464). Escritura fuera de destino al extraer archivos no confiables. Objetivo unzipper 0.12.5 o posterior corregido. No se extraen documentos entrantes a disco.
- [G · GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g). Exclusiones absolutas omitidas con llaves en la ruta base. Objetivo glob 14.0.6 o posterior corregido. El ZIP utiliza entradas explícitas en memoria.
- [V · GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq). Límites de buffer en UUID v3/v5/v6. Objetivo uuid 11.1.1 o posterior corregido. No se identificó uso de esas variantes con buffer suministrado.
- [CVE-2026-128347](https://github.com/advisories/GHSA-jf4h-9vf8-6gmp). Aviso directo adicional de lectura de archivos locales, sin revisar por GitHub. El exportador usa WorkbookWriter pero no addImage ni rutas aportadas por usuarios. Prohibir entradas de archivo, notas complejas, imágenes externas e importación XLSX sin nueva revisión. La lectura de ExcelJS en integración usa libros generados localmente.

No se identificó una ruta de explotación en la generación actual para estos cuatro casos. Riesgo residual condicionado a que se mantengan dichos controles. Revisar avisos directos fuera de npm antes de publicar. ExcelJS 4.4.0 sigue siendo la última estable consultada. Los mínimos corregidos exceden ^0.10.11, ^7.1.4 y ^8.3.0 respectivamente. Se descartó la degradación propuesta a 1.7.0, los overrides incompatibles y las versiones preliminares.

## Comparativa aislada

Instalaciones temporales independientes con npm install --ignore-scripts --save-exact, sin ejecutar scripts de instalación. Misma matriz sintética de 4380 filas y 50 columnas, 20 textos y 30 duraciones de 1500 minutos por fila. Un calentamiento y cinco escrituras en memoria. Se inspeccionó XML de la hoja para confirmar filtro A5:AX4385, congelación, combinación y ausencia de etiqueta de fórmula simple. Este microbenchmark no sustituye la medición completa de 15A.

| Escritor MIT | Mediana | Bytes | Avisos npm | Observación |
|---|---:|---:|---:|---|
| ExcelJS 4.4.0 | 510 ms | 751099 | 8 | Base actual |
| [@andreeewill/exceljs 6.0.2](https://github.com/andreeewill/exceljs) | 527 ms | 751099 | 0 | +3.3 %, API progresiva equivalente en el ensayo |
| [write-excel-file 4.1.18](https://gitlab.com/catamphetamine/write-excel-file) | 679 ms | 743168 | 0 | +33.1 %, requiere adaptar el modelo de celdas |

Ambos declaran un único mantenedor en npm. Se observaron gitHead baceaff7ff5735ac58c498fa4191aa5f3d40541b y dde4f076f92fbc7e7b73c11d8ade7d08fd22a801 respectivamente. No se obtuvo URL de atestación en la consulta. El fork requiere Node ≥22.13, cambia archiver a 8 y depende de otro fork del mismo mantenedor para unzipper. Su instalación advierte sobre lodash.isequal obsoleto. La protección de rutas de imágenes se declara opcional. La alternativa especializada requiere Node ≥18 y usa fflate y archiver-node. Los recuentos de candidatos corresponden a instalaciones individuales, sin mezclarlas con el backend.

**Decisión propuesta**. Evaluar primero el fork por compatibilidad, condicionado a aprobar su incorporación, verificar procedencia de ambos paquetes, diferencias de código, mantenimiento y licencias transitivas. Si se descarta, probar la alternativa especializada y revisar la desviación superior al 25 %. Cero avisos por sí solo no acredita la seguridad de una bifurcación.

## Validación y mantenimiento

Con el árbol vigente pasaron 19 pruebas de contratos, 47 unitarias y 9 integraciones de fases 7 y 8 con PostgreSQL temporal. Pasaron build, typecheck y ESLint. Nueve casos nuevos inspeccionan XML, cadenas literales, duraciones superiores a 24 h, importes de prueba, filtros, celdas combinadas y ausencia de fórmulas, medios, macros y relaciones externas. Docker production se construyó sin caché y se inspeccionó sin red.

Tras aprobar una sustitución, exigir instalación limpia con lockfile, auditoría de imagen y workspaces, pruebas completas de los nueve formatos XLSX, apertura en Excel y LibreOffice, ZIP firmado y benchmark 15A. Límites de referencia de 800 ms, 500 MiB RSS y p95 personal inferior a 1 s. No se acreditaron estos límites para candidatos. Retirar el lector anterior o aislarlo en desarrollo.

Ejecutar npm run security:audit antes de publicar, mensualmente y al cambiar dependencias. Conservar código de salida, fecha, versiones y JSON del análisis. Usar npm ci y fijar versiones directas al adoptar sustitutos. No usar audit fix --force. Una excepción requiere aprobación explícita, responsable, controles compensatorios y fecha de revisión. Si falla una actualización, volver al conjunto anterior de manifiestos, código, lockfile e imagen probada, y repetir comprobaciones. No se requiere rollback de PostgreSQL.
