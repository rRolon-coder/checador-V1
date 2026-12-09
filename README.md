# Checador

Base de la fase 0 del sistema de control de asistencia. Es un monorepositorio npm con un backend Express, un frontend React/Vite, contratos Zod compartidos y PostgreSQL 18. Todavía no incluye autenticación, asistencia, integridad criptográfica ni WhatsApp.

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

2. Sustituir `replace-with-a-local-password` por la misma contraseña local en ambos archivos. Los archivos `.env` están excluidos de Git.
3. Instalar las dependencias:

   ```powershell
   npm ci
   ```

4. Iniciar PostgreSQL y esperar a que esté saludable:

   ```powershell
   docker compose up -d postgres
   docker compose ps
   ```

5. Aplicar las migraciones. En fase 0 no hay tablas funcionales; el comando prepara el historial de Drizzle:

   ```powershell
   npm run db:migrate
   ```

6. Iniciar backend y frontend:

   ```powershell
   npm run dev
   ```

Abrir <http://127.0.0.1:5173>. La pantalla consulta al backend mediante el proxy de Vite y muestra si PostgreSQL también está disponible. El backend escucha en <http://127.0.0.1:3000>.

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
| `npm run test:coverage` | Ejecuta pruebas de aplicaciones con cobertura. |
| `npm run db:generate` | Genera una migración revisable a partir del esquema Drizzle. |
| `npm run db:migrate` | Aplica migraciones pendientes a la URL configurada. |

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

## Decisiones de fase 0

- La API y el frontend usan el mismo prefijo `/api`; Vite lo redirige al backend durante desarrollo.
- Readiness incluye PostgreSQL, mientras liveness no depende de servicios externos.
- No existe DDL funcional todavía para evitar adelantar fases. Cada migración futura se generará con Drizzle, se revisará y después se aplicará explícitamente.
- Las credenciales de los ejemplos son marcadores y deben reemplazarse sólo en archivos `.env` locales.
