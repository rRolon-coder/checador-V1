# Instrucciones del equipo backend

Aplican a `apps/backend` y complementan las instrucciones de la raíz. Este equipo es
responsable de servidor, base de datos, migraciones, autorización, reglas de
negocio, integridad, WhatsApp, jobs, contratos API, OpenAPI, pruebas backend e
infraestructura. No modificar `apps/frontend` sin autorización explícita.

## Arquitectura y API

- Mantener módulos por dominio en `src/modules`; añadir repositorios o capas sólo
  cuando resuelvan una necesidad real. Evitar servicios vacíos y abstracciones
  genéricas.
- Antes del código de un módulo público, acordar el contrato según el flujo Contract
  First de `docs/ARCHITECTURE.md`. Actualizar en el mismo cambio Zod, tipos,
  OpenAPI, ejemplos y pruebas de contrato.
- Validar con Zod en todos los límites. No exponer filas Drizzle, hashes, secretos,
  IDs internos de sesión ni detalles de infraestructura.
- Autorización en servidor por rol y recurso, con denegación por defecto. No confiar
  en navegación ni controles visuales.
- Mantener errores `{code,message,details?,requestId}` estables y mensajes públicos
  sin información sensible.

## Persistencia y seguridad

- SQL parametrizado, transacciones explícitas, locks en orden uniforme e
  idempotencia. Migraciones Drizzle aditivas, revisables y reproducibles.
- Roles PostgreSQL mínimos y separados. Probar restricciones, concurrencia y
  persistencia con PostgreSQL real cuando sean relevantes; los mocks no sustituyen
  pruebas críticas.
- Sesiones opacas PostgreSQL, CSRF en mutaciones, cookies seguras, Argon2id y rate
  limit conforme a la arquitectura vigente.
- Evidencia append-only: nunca UPDATE/DELETE/TRUNCATE ni reserializar eventos o
  checkpoints históricos. Firma, evento y cambios de negocio deben confirmar en la
  misma transacción. No fabricar ubicación, regreso, salida ni timestamps.
- No modificar el protocolo criptográfico v1 sin decisión explícita, nueva versión y
  vectores reproducibles. Claves privadas fuera de BD, repositorio, imagen y logs.

## Pruebas y documentación

- Cubrir servicios con unitarias y HTTP con Supertest. Usar PostgreSQL real para
  migraciones, grants, transacciones, locks y append-only.
- Ejecutar al menos typecheck, lint y pruebas backend afectadas; build e integración
  cuando correspondan. Reportar cualquier prueba omitida.
- Mantener `docs/`, README, `.env.example`, contratos y `/api/openapi.json`
  sincronizados. Documentar decisiones y limitaciones, sin afirmar cumplimiento
  legal, GPS certificado ni invulnerabilidad.
- Para Meta, usar adaptador fake local hasta que exista autorización expresa para
  llamadas reales.
