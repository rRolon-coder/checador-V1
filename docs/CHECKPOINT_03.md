# Checkpoint 03 · Backend · 15 de diciembre de 2026

**Estado técnico — READY_WITH_PENDING.** Desarrollo backend concluido con pendientes documentales, operativos y de dependencias. Sin bloqueantes funcionales detectados en el alcance probado.

**Publicación — NO_GO.** Falta resolver o aceptar formalmente riesgos de dependencias y completar infraestructura, secretos y recuperación externa. Este informe no autoriza exponer el servicio.

## Ejecución nueva

Se revisaron los antecedentes de [CP01](CHECKPOINT_01.md) y [CP02](CHECKPOINT_02.md), las instrucciones de repositorio y las guías vigentes. Se incluyeron los cambios locales de 9A. Sin cambios funcionales, frontend, llamadas a Meta, despliegue ni acceso a datos de la instalación real.

| Comprobación | Resultado |
|---|---|
| npm run build y npm run typecheck con -w @checador/contracts -w @checador/backend | Ambos correctos |
| npm run lint y git diff --check | Salida 0 en ambos. Git comprueba el diff de archivos seguidos |
| npm test en ambos workspaces | 15 contratos en 6 archivos y 31 unitarias en 8 archivos |
| npm run test:integration sobre PostgreSQL 18 Alpine | 49 aprobadas en 7 archivos. El beforeAll de fase 5 excedió 10 s y quedaron 4 sin ejecutar |
| npm exec -w @checador/backend -- vitest run integration/phase5.integration.test.ts --hookTimeout=60000 | 4/4 en otra base limpia. Error de envío provocado por el fake para comprobar reintentos |
| Resultado consolidado | 99 pruebas distintas aprobadas, 53 de integración. Sin repetir la suite completa |
| Migraciones | 9 filas en drizzle.__drizzle_migrations en la base transversal creada desde cero |

Las opciones de serialización y timeout enviadas al script raíz quedaron en npm y no llegaron a Vitest. Sólo se corrigió la invocación del archivo afectado. No se modificaron pruebas ni código productivo. Se usó un clúster Docker nuevo con puerto efímero de loopback, contraseña aleatoria, bases separadas terminadas en _test y claves sintéticas. Se detuvo el clúster sin eliminar bases. Las suites migran sus propias bases como parte de su preparación.

Migraciones aplicadas en orden del journal Drizzle, desde 0000_exotic_randall_flagg, 0001_jazzy_sentinel, 0002_right_phalanx, 0003_handy_hannibal_king, 0004_perpetual_azazel, 0005_living_beyonder, 0006_solid_pride y 0007_wise_tigra hasta 0008_marvelous_supernaut.

## Flujo transversal ejecutado

En cross_test se reutilizaron los auxiliares de fase 5 en una ejecución puntual contra el backend compilado. Se autenticó al administrador por HTTP. Sus servicios crearon trabajador activo, teléfono, horario semanal, zona, asignaciones y configuración. El webhook firmado, proveedor fake, inbox y outbox procesaron entrada, salida temporal con motivo, regreso y salida definitiva. Una jornada COMPLETED el 15 de diciembre en America/Mexico_City.

Por HTTP se justificó la jornada, se consultaron original, efectivo e intervenciones y se compararon estadísticas. Se mantuvo una jornada completa con entrada tardía, salida anticipada y un permiso con duración conocida inferior a un minuto. Interventions.JUSTIFY pasó a contabilizar una intervención. El campo days.justified permaneció en cero porque no hubo ausencia. La suite 7 contrastó además métricas originales y efectivas tras correcciones y calendario histórico.

| Descarga HTTP | Resultado |
|---|---|
| GET /api/analytics/reports/ATTENDANCE/export con format=xlsx | 7 398 bytes, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet |
| Misma consulta con format=pdf | 2 213 bytes, application/pdf |
| POST /api/evidence/exports tras autenticar al auditor y enviar CSRF | 21 735 bytes, application/zip |

Las tres respuestas devolvieron 200 y Content-Disposition attachment con nombre y extensión. El ZIP se abrió en memoria. La comprobación transversal de PDF y XLSX fue de transporte, complementada por las pruebas de contenido de fase 7.

Las suites cubrieron permisos por perfil, acceso propio, historial HTTP de suspendidos e inactivos, rechazo geográfico, deduplicación, cierre sin salida ficticia, recuperación de tareas y reinicio de workers con mensajes pendientes, incluido fallo de confirmación. La recuperación de mensajes se ensayó recreando workers. El reinicio de contenedores procede de 9A.

## Integridad comprobada ahora

- Se recalcularon hashes SHA-256 y validaron firmas Ed25519 de los 12 eventos exportados y enlaces desde 64 ceros. Secuencias 1 a 7 de configuración y trabajador, 8 a 11 de movimientos, 12 ATTENDANCE_JUSTIFY con actor, motivo, trabajador, fecha e identificador de intervención.
- Las 24 referencias de los cuatro movimientos coincidieron por tipo, identificador y hash con referencias previas de la cadena. Ocho configuraciones en el paquete.
- Firma del manifiesto sobre contenido canónico sin firma y hashes de los 11 archivos correctos. Sin coincidencias de los marcadores de clave privada, contraseñas de prueba, secretos de sesión y webhook ni tokens CSRF buscados en los archivos. Es una comprobación acotada a esos marcadores.
- Las suites de integridad y extracción comprobaron protección append-only con rol ordinario, checkpoints internos, concurrencia, rotación, rollback, igualdad de eventos antes y después de extraer, segmento 1–2 de tres eventos y corrección posterior declarada fuera del segmento. Los checkpoints son internos.

## Infraestructura y recuperación

**Nueva comprobación sobre los contenedores aislados detenidos de 9A.** Backend y PostgreSQL sin enlaces de puertos publicados. Los logs conservados no contenían los valores largos de configuración sintética buscados. La prueba unitaria de producción rechazó fake, proxy, credenciales, rol y ruta de firma inválidos.

**Evidencia reutilizada de 9A.** Sin cambios posteriores que invaliden las pruebas. Se construyeron imágenes backend y tools, se validaron Compose y Caddy, arranque aislado, UID 1000, liveness/readiness 200, OpenAPI 404, reinicio persistente, SIGTERM con drenado y rechazo de PEM ausente o ajeno. Se inspeccionaron variables de imagen y ausencia de .env y PEM bajo /app. No equivale a escaneo forense de todas las capas. El servicio HTTP usa checador_http con rol checador_runtime. La CLI de migración usa postgres en el clúster dedicado y requiere control estricto de operadores. Sólo Caddy publica puertos en la definición de producción.

Se cotejaron [instalación](DEPLOYMENT.md) y [operación](OPERATIONS.md) con Compose y recovery.mjs. En 9A pg_dump -Fc y la identidad se cifraron separadamente con AES-256-GCM, con SHA-256 del cifrado. La recuperación en clúster nuevo sin red conservó instalación, secuencia 1, firma y hash b745795a3b8e736dfe7e15fd63deb3c76db67e7d7c375130006a78468eed1a00. El evento 2 firmado en la copia enlazó ese hash. No se repitió el ensayo. Límite de 512 MiB de dump comprimido en memoria. Destino simulado local, sin validar almacenamiento remoto.

La restauración crea un laboratorio con trust local, sin workers ni puertos. Nunca promoverlo directamente. La prevención de divergencia en producción requiere intervención humana, aislar el escritor previo, contrastar cabecera con referencias externas, reconciliar posteriores y autorizar un único escritor. Conservar claves de descifrado separadas de los respaldos y probar su recuperación.

## Dependencias de ejecución

npm audit --omit=dev volvió a marcar **2 altas y 6 moderadas**. Ocho paquetes, tres defectos de origen. Las rutas siguientes comienzan en @checador/backend → E, donde E es exceljs 4.4.0 directo. Se contrastó el árbol de 9A y el código de generación y lectura de la biblioteca.

| Paquete y versión | Nivel | Ruta desde E | Aviso y riesgo residual actual |
|---|---|---|---|
| exceljs 4.4.0 | Alta | Directo | U, G y V heredados. Exposición baja condicionada al uso exclusivo de escritura |
| unzipper 0.10.14 | Alta | E → unzipper | U. Impacto alto potencial, sin extracción entrante identificada |
| archiver 5.3.2 | Moderada | E → archiver | G. Bajo con buffers |
| archiver-utils 2.1.0 y 3.0.4 | Moderada | E → archiver → archiver-utils o vía zip-stream | G. Bajo sin selección de rutas |
| zip-stream 4.1.1 | Moderada | E → archiver → zip-stream | G. Bajo sin patrones externos |
| glob 7.2.3 | Moderada | Ambas rutas de archiver-utils → glob y rimraf → glob | G. Bajo sin exclusiones absolutas |
| rimraf 2.7.1 | Moderada | E → unzipper → fstream 1.0.12 → rimraf | G. Bajo sin extracción ni borrado por patrones de usuario |
| uuid 8.3.2 | Moderada | E → uuid | V. Bajo con v4 |

- **U** [GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464). La extracción a disco de archivos no confiables puede escribir fuera del destino. El servidor genera hojas en memoria y ZIP propios. Mantener prohibida la extracción de archivos entrantes, raíz de contenedor de sólo lectura y usuario restringido. Objetivo unzipper 0.12.5 o posterior corregido.
- **G** [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g). Con llaves en la ruta base, una exclusión absoluta puede omitirse. No se identificó empaquetado del árbol de disco mediante patrones de exclusión. Mantener lista explícita de archivos en memoria y actualizar el conjunto a una línea compatible con glob 14.0.6 corregido.
- **V** [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq). Escritura sin control de límites en v3/v5/v6 con buffer suministrado. ExcelJS importa v4 y el servidor usa randomUUID. Evitar esas variantes con buffer y buscar una línea compatible con uuid 11.1.1 corregido.

Ninguna de las tres condiciones se identificó como alcanzable desde las operaciones actuales revisadas. El riesgo cambiaría al introducir importaciones, empaquetado de directorios o nuevas llamadas UUID. No existe corrección compatible identificada dentro de los rangos actuales. npm propone degradar a ExcelJS 1.7.0 con ruptura. No se aplicaron cambios. **Decisión previa a publicar** — adoptar una versión compatible corregida cuando exista, aprobar sustitución con regresión de reportes y evidencia, o documentar aceptación explícita con responsable, controles y fecha de revisión. La aceptación sigue pendiente.

## Contratos y frontend

Comparación en memoria de Express y OpenAPI de desarrollo tras normalizar parámetros. **72 pares de método y ruta en cada lado, cero diferencias**. Las pruebas de contratos y HTTP cubren esquemas seleccionados. No se demostró equivalencia exhaustiva campo por campo. [Onboarding](FRONTEND_ONBOARDING.md) describe cookie de sesión, renovación de CSRF, cambio de contraseña y errores con code, message, details opcional y requestId. OpenAPI describe tipos binarios pero omite Content-Disposition en las descargas. Caddy reserva /api/* en el mismo origen, bloquea diagnóstico y deja 404 para la futura interfaz. No se validó el cliente real.

## Decisión y requisitos de salida

- **BLOQUEANTE para publicación** — cerrar o aceptar formalmente los riesgos U, G y V. Ningún bloqueante de desarrollo identificado.
- **NO BLOQUEANTE** — completar documentación OpenAPI de Content-Disposition y del límite general 429. Tener presente el límite de memoria de recuperación.
- **MEJORA** — pasar opciones de Vitest directamente al workspace y serializar integración en equipos con alta contención. Conservar una prueba transversal reproducible en CI si se aprueba.
- **PENDIENTE EXTERNO** — servidor endurecido, DNS, HTTPS real y renovación, secretos y permisos definitivos, número y webhook Meta, almacenamiento separado, programación y alertas de copias, ensayo de recuperación remota y procedimiento de reconciliación. Validar frontend bajo el mismo origen antes de abrir la interfaz.

Mantener **NO_GO** hasta verificar estos requisitos de publicación. No se ejecutó despliegue ni se modificó la instalación existente.
