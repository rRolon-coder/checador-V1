# Checador

Implementación hasta la fase 1 del sistema de control de asistencia. Incluye autenticación con sesiones PostgreSQL, administración de cuentas y roles, frontend React y contratos Zod compartidos. Todavía no incluye trabajadores, asistencia, integridad criptográfica ni WhatsApp.

## Requisitos

- Node.js 24 LTS y npm 11 o posteriores.
- Docker con Docker Compose.

Las versiones de dependencias quedan fijadas por `package-lock.json`. PostgreSQL sólo publica su puerto en `127.0.0.1` para desarrollo.

## Instalación desde cero

1. Copiar la configuración de ejemplo:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item apps/backend/.env.example apps/backend/.env
   ```

2. Sustituir `replace-with-a-local-password` por la misma contraseña local en ambos archivos y reemplazar `SESSION_SECRET` por al menos 32 caracteres aleatorios. Los archivos `.env` están excluidos de Git.
3. Instalar las dependencias:

   ```powershell
   npm ci
   ```

4. Iniciar PostgreSQL y esperar a que esté saludable:

   ```powershell
   docker compose up -d postgres
   docker compose ps
   ```

5. Aplicar explícitamente las migraciones:

   ```powershell
   npm run db:migrate
   ```

   La cuenta indicada en `DATABASE_URL` debe poder crear roles durante la primera
   migración. Ésta crea los grupos `checador_migrator` y `checador_runtime`; el
   backend cambia automáticamente al segundo mediante
   `DATABASE_RUNTIME_ROLE=checador_runtime` y opera con permisos mínimos.

6. Crear el primer administrador. El comando solicita la contraseña temporal sin mostrarla; no existen credenciales predeterminadas:

   ```powershell
   npm run bootstrap:admin -- --username admin --display-name "Administrador"
   ```

   Sólo funciona mientras no exista otro administrador habilitado. La cuenta deberá cambiar la contraseña temporal al iniciar sesión.

7. Iniciar backend y frontend:

   ```powershell
   npm run dev
   ```

Abrir <http://127.0.0.1:5173>. El backend escucha en <http://127.0.0.1:3000> y publica OpenAPI en <http://127.0.0.1:3000/api/openapi.json>.

## Autenticación y sesiones

- Sesiones opacas almacenadas en PostgreSQL; no se utilizan JWT.
- Cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- Expiración inicial configurable de ocho horas de inactividad (`SESSION_TTL_MS=28800000`), renovada durante el uso activo.
- CSRF sincronizado por sesión para login y toda operación mutante.
- El identificador de sesión se regenera después del login y del cambio de contraseña.
- Cambios de contraseña, restablecimientos, deshabilitación y cambios de roles revocan las sesiones aplicables.
- Cinco intentos fallidos en quince minutos bloquean inicialmente durante quince minutos; los tres valores son configurables.
- En producción, configurar `TRUST_PROXY_HOPS=1` cuando el backend esté detrás del Caddy previsto.

Roles disponibles: `ADMIN`, `EMPLOYEE` y `AUDITOR`. `ADMIN` puede coexistir con `EMPLOYEE`; `AUDITOR` es exclusivo. El backend aplica denegación por defecto y valida todos los permisos.

## Endpoints de fase 1

| Método y ruta | Uso |
|---|---|
| `GET /api/auth/csrf` | Inicializar sesión y obtener protección CSRF. |
| `POST /api/auth/login` | Iniciar sesión. |
| `POST /api/auth/logout` | Cerrar sesión. |
| `GET /api/auth/me` | Consultar usuario y roles actuales. |
| `POST /api/auth/change-password` | Cambiar contraseña temporal o voluntaria. |
| `GET /api/users` | Listar cuentas; sólo ADMIN. |
| `POST /api/users` | Crear cuenta temporal; sólo ADMIN. |
| `GET /api/users/:id` | Consultar cuenta; sólo ADMIN. |
| `PATCH /api/users/:id` | Modificar nombre, estado o roles; sólo ADMIN. |
| `POST /api/users/:id/reset-password` | Restablecer contraseña temporal; sólo ADMIN. |
| `POST /api/users/:id/revoke-sessions` | Revocar sesiones; sólo ADMIN. |

## Health checks

- `GET /api/health/live`: confirma que el proceso HTTP responde; no depende de PostgreSQL.
- `GET /api/health/ready`: ejecuta `select 1`; responde `200` cuando PostgreSQL está disponible y `503` en caso contrario.

Ejemplo:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health/ready
```

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | Compila contratos e inicia backend y frontend con recarga. |
| `npm run build` | Genera los tres builds en orden. |
| `npm run typecheck` | Comprueba TypeScript estricto en todos los workspaces. |
| `npm run lint` | Ejecuta ESLint con cero advertencias permitidas. |
| `npm test` | Ejecuta las pruebas unitarias e HTTP iniciales. |
| `npm run test:integration` | Ejecuta autenticación contra PostgreSQL real indicado por `TEST_DATABASE_URL`. |
| `npm run test:coverage` | Ejecuta pruebas de aplicaciones con cobertura. |
| `npm run db:generate` | Genera una migración revisable a partir del esquema Drizzle. |
| `npm run db:migrate` | Aplica migraciones pendientes a la URL configurada. |
| `npm run bootstrap:admin -- --username ... --display-name ...` | Crea de forma interactiva el primer administrador. |

Para detener el entorno local:

```powershell
docker compose down
```

El volumen `postgres_data` conserva la base de datos. Eliminarlo con `docker compose down --volumes` destruye los datos locales y no forma parte del procedimiento habitual.

Si Windows no permite enlazar el puerto `5432`, asignar otro puerto libre en el `.env` raíz, por ejemplo `POSTGRES_PORT=55432`, y usar el mismo puerto en `DATABASE_URL` dentro de `apps/backend/.env`.

## Estructura

```text
apps/backend/       API Express, configuración, PostgreSQL y Drizzle
apps/frontend/      interfaz React/Vite
packages/contracts/ esquemas Zod y tipos compartidos
docs/               requisitos y decisiones del producto
compose.yaml        PostgreSQL de desarrollo
```

## Pruebas de integración

Las pruebas se niegan a ejecutar si la base no termina en `_test`. Ejemplo:

```powershell
docker exec checador-postgres-1 createdb -U checador_app checador_phase1_test
$env:TEST_DATABASE_URL='postgresql://checador_app:contraseña@127.0.0.1:5432/checador_phase1_test'
npm run test:integration
```

La suite cubre sesiones persistentes, expiración y revocación, CSRF, rate limit, cambio obligatorio, permisos, auditor exclusivo, cuenta deshabilitada, restablecimiento y protección concurrente del último administrador.

## Prueba manual

1. Ejecutar PostgreSQL, migraciones, bootstrap y `npm run dev`.
2. Abrir <http://127.0.0.1:5173> e iniciar sesión con la credencial temporal elegida.
3. Confirmar que sólo se permite cambiar la contraseña antes de acceder al layout.
4. En **Cuentas**, crear perfiles ADMIN, EMPLOYEE o AUDITOR, modificar estado/roles, restablecer contraseña y revocar sesiones.
5. Iniciar sesión en otra ventana con cada perfil y confirmar que sólo ADMIN accede a **Cuentas**.

## Decisiones de fases 0 y 1

- La API y el frontend usan el mismo prefijo `/api`; Vite lo redirige al backend durante desarrollo.
- Readiness incluye PostgreSQL, mientras liveness no depende de servicios externos.
- Las migraciones se generan con Drizzle, se revisan y se aplican explícitamente. El registro de actividad es append-only mediante triggers PostgreSQL.
- PostgreSQL separa el rol propietario/migrador del rol `NOLOGIN` usado por la aplicación. El rol runtime sólo puede mutar el estado operativo necesario y no puede borrar cuentas ni modificar evidencia de actividad.
- La protección del último administrador usa una transacción y un lock advisory global; la exclusividad de AUDITOR usa un lock advisory por usuario y trigger de base de datos.
- Las contraseñas se almacenan con Argon2id y parámetros explícitos; nunca se devuelven hashes en la API.
- Las credenciales de los ejemplos son marcadores y deben reemplazarse sólo en archivos `.env` locales.
