# Instrucciones para agentes de desarrollo

Leer docs/REQUIREMENTS.md, ARCHITECTURE.md, DATABASE.md e IMPLEMENTATION.md antes de trabajar. REQUIREMENTS distingue decisiones aprobadas de propuestas; no alterar las primeras. Ante ambigüedad menor, elegir solución simple y documentarla; si afecta integridad, privacidad o reglas aprobadas, señalarla antes de implementar.

- Producto nuevo, no reutilizar demo. Monorepo npm workspaces, TypeScript strict. Implementar solo fase solicitada. No microservicios, Redis, PostGIS, QR/NFC, SaaS, nómina, MFA ni herramientas de auditoría.
- Validar con Zod en límites, autorización servidor por rol y recurso, SQL parametrizado, transacciones explícitas. No confiar en UI. No introducir abstracciones sin uso.
- Evidencia append-only: nunca UPDATE/DELETE/TRUNCATE ni reserializar eventos históricos. Toda corrección es evento nuevo. Firma y proyección en transacción. No fabricar ubicación, regreso o salida. No confirmar antes de commit. Mantener locks ordenados e idempotencia.
- Secretos fuera de Git, imágenes y logs. .env.example solo placeholders. No registrar tokens, contraseñas, claves ni datos personales innecesarios. No ejecutar despliegues, llamadas Meta reales ni operaciones destructivas sin autorización.
- Migraciones revisables, roles DB mínimos, pruebas de integración con PG real cuando posible. No sustituir pruebas críticas por mocks exclusivamente. Usar adaptador fake para Meta en local.
- Ejecutar comprobaciones disponibles; reportar resultados reales, limitaciones y decisiones. No declarar éxito si no se ejecutó. Mantener docs y contratos sincronizados. No hacer commits ni push salvo solicitud.
- Priorizar entregables funcionales, interfaz sencilla y accesible, errores claros en español. No ampliar alcance por iniciativa propia.
