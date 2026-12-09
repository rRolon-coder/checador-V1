# Plan de implementación

Objetivo: comenzar inmediatamente, entregar verticalmente, evitar otra ronda de diseño. Estimación anterior 14–21 días laborables orientativa, no compromiso. Meta y normativa pueden bloquear producción, no desarrollo local.

| Fase | Trabajo | Criterio de terminación |
|---|---|---|
| 0 | Workspaces, TS, React/Vite, Express, contratos, Compose dev PG, Drizzle, lint/test/build, env, README | Arranque limpio documentado, health, build y test pasan |
| 1 | Auth, sesiones, roles, bootstrap admin, pantallas login/cambio contraseña | CSRF, revocación, auditor exclusivo, autorización y pruebas de acceso cruzado |
| 2 | Núcleo de firma y versionado mínimo antes de CRUD histórico | Vectores JCS/Ed25519, append atómico, rollback, concurrencia, grants, checkpoint |
| 3 | Trabajadores, teléfonos, horarios, zonas, settings, pantallas admin | Historial inmutable y cambios efectivos correctos; suspensión temporal/indefinida |
| 4 | Motor asistencia, proyecciones, geofence, cierre y jobs | Cuatro movimientos, salida desde permiso, zona fija, corte sin salida ficticia, reinicio/idempotencia |
| 5 | WhatsApp fake y Meta adapter, inbox/outbox, conversación | Firma webhook, duplicados, expiración, ubicación, timestamp, confirmación tras commit |
| 6 | Correcciones e historial trabajador | Original intacto, jornada completa administrativa, corrección de corrección, permisos |
| 7 | Dashboard y reportes PDF/Excel | Sin registro neutral, tiempos desconocidos cuando corresponda, filtros y consistencia |
| 8 | Extracción auditor ZIP y documentación protocolo | Segmento continuo, referencias, claves/checkpoints, manifiesto, sin verificador ni dictamen |
| 9 | Producción, backups externos, restauración, hardening, pruebas E2E | Deploy reproducible, restore probado, secretos protegidos, checklist legal/Meta resuelto antes de uso real |

Se adelanta integridad respecto al orden preliminar para no crear configuraciones históricas sin protección. Frontend puede avanzar en paralelo con contratos compartidos. No generar toda la aplicación en una sola ejecución.

## Prompt inicial para Codex
Lee AGENTS.md y docs/*.md. Implementa exclusivamente fase 0 en un repositorio nuevo; no reutilices código de la demo. Inicializa npm workspaces apps/backend, apps/frontend, packages/contracts; TypeScript strict, Express 5, React/Vite, Zod, Drizzle/pg, Vitest, Supertest, Pino, Compose dev con PostgreSQL y .env.example sin secretos. Crea health endpoints y una pantalla mínima que compruebe conexión API. Configura scripts raíz dev/build/typecheck/lint/test/db:migrate según corresponda. Verifica versiones compatibles, fija lockfile. No implementes todavía auth, asistencia ni WhatsApp. Ejecuta verificaciones disponibles y reporta comandos, resultados reales, archivos modificados y bloqueos. Si una dependencia o Docker no está disponible, no simules éxito. Documenta cómo arrancar desde cero.

## Plantilla para fases siguientes
Lee documentos y código existente. Implementa solo fase N y sus dependencias indispensables; identifica discrepancias antes de modificar. Añade migraciones, contratos, pruebas y UI cuando corresponda. No cambies decisiones aprobadas. Ejecuta typecheck/lint/test/build y pruebas de integración aplicables; informa fallos y pendientes. Actualiza documentación si cambias una propuesta técnica. No avances a otra fase sin revisión.

## Pruebas críticas
Concurrencia de dos checadas y cierre; duplicados webhook; rollback de firma; intento de modificación por rol DB; alteración de payload detectada en pruebas; cambio de horario al día siguiente; revocación zona; suspensión durante jornada; salida definitiva desde permiso; mensajes atrasados; corte medianoche y reinicio; correcciones encadenadas; acceso propio y auditor exclusivo; exportación con eventos intermedios y correcciones posteriores; restauración y rotación. Pruebas de criptografía son QA, no funcionalidad de auditoría.

## Checklist antes de producción
Meta habilitada y webhook real probado; zona horaria y parámetros iniciales confirmados; política legal y privacidad revisadas; proveedor de backup y retención acordados; restauración probada; credenciales iniciales entregadas de forma segura; dominio/TLS, firewall, NTP, logs y health checks; custodia de clave y referencia pública documentadas. No afirmar cumplimiento legal ni GPS certificado.
