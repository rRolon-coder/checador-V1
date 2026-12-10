# Instrucciones generales para agentes

Antes de trabajar, leer `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`,
`docs/DATABASE.md`, `docs/IMPLEMENTATION.md` y las instrucciones `AGENTS.md`
más cercanas al archivo que se modificará. `REQUIREMENTS.md` distingue decisiones
aprobadas de propuestas: no convertir propuestas en decisiones ni alterar la línea
base sin autorización.

## Propiedad del monorepositorio

- `apps/backend`: equipo backend.
- `apps/frontend`: equipo frontend.
- `packages/contracts`: contratos públicos compartidos, mantenidos principalmente
  por backend y coordinados con frontend.
- `infrastructure`: equipo backend.
- `docs`: documentación compartida; quien cambie comportamiento o contratos debe
  mantenerla sincronizada.

El agente backend no modifica `apps/frontend` sin autorización explícita. El agente
frontend no modifica `apps/backend`, migraciones, infraestructura ni contratos
públicos sin coordinación previa. No mover, eliminar ni reescribir trabajo del otro
equipo para resolver conflictos.

## Reglas comunes

- Producto nuevo en monorepo npm workspaces, TypeScript strict. Implementar sólo la
  fase y el equipo solicitados; fases 0, 1 y 2 se consideran implementadas.
- No introducir microservicios, Redis, PostGIS, QR/NFC, SaaS, nómina, MFA,
  blockchain ni herramientas de auditoría fuera del plan aprobado.
- Secretos fuera de Git, imágenes y logs. `.env.example` contiene únicamente
  placeholders. No desplegar, llamar Meta real ni ejecutar operaciones destructivas
  sin autorización.
- Ejecutar comprobaciones proporcionales al área modificada y reportar resultados
  reales. No declarar pruebas no ejecutadas. No hacer commits, crear ramas ni push
  salvo solicitud explícita.
- Mantener errores de usuario claros en español, datos personales mínimos y
  accesibilidad básica.

## Contract First y coordinación

Antes de implementar un módulo público, backend propone y coordina endpoints,
métodos, parámetros, paginación, esquemas Zod de request/response, errores,
permisos y ejemplos. Los contratos acordados se integran temprano en `develop` para
que frontend pueda trabajar con fixtures tipados. Los modelos Drizzle y tipos
internos nunca son contratos públicos.

Una modificación incompatible requiere coordinación explícita, plan de migración y
actualización conjunta de contratos, OpenAPI, fixtures y consumidores. Preferir
cambios aditivos. No introducir Orval ni otro generador durante esta transición;
puede reevaluarse cuando la API sea estable.

## Flujo Git documentado

- `main`: producción.
- `staging`: cambios aprobados próximos a desplegar.
- `develop`: integración de ambos equipos.
- `feature/backend-*`: funcionalidades backend.
- `feature/frontend-*`: funcionalidades frontend.
- `hotfix/*`: correcciones urgentes originadas desde producción.

No crear ramas permanentes separadas por equipo. Los contratos compartidos de los
que dependan ambos equipos se integran primero en `develop`.
