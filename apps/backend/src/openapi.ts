import {overtimePaths} from './modules/overtime/openapi.js';
import {pushPaths,pushMessage} from './modules/push/openapi.js';
import {
  apiErrorSchema,
  authenticatedSessionSchema,
  changePasswordRequestSchema,
  createUserRequestSchema,
  csrfResponseSchema,
  healthResponseSchema,
  loginRequestSchema,
  publicUserSchema,
  readinessResponseSchema,
  resetPasswordRequestSchema,
  updateUserRequestSchema,
  userListResponseSchema,
} from '@checador/contracts';
import { z } from 'zod';
import { phase3Paths,phase3Schemas,phase3Tags } from './phase3-openapi.js';
import { phase4Paths,phase4Schemas,phase4Tags } from './phase4-openapi.js';
import { phase6Paths,phase6Schemas,phase6Tags } from './phase6-openapi.js';
import { phase7Paths,phase7Schemas,phase7Tags } from './phase7-openapi.js';
import { evidencePaths } from './phase8-openapi.js';

const json = (schema: z.ZodType) => z.toJSONSchema(schema);

const jsonBody = (schema: string) => ({
  required: true,
  content: {
    'application/json': { schema: { $ref: `#/components/schemas/${schema}` } },
  },
});

const response = (description: string, schema?: string) => ({
  description,
  ...(schema === undefined
    ? {}
    : {
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${schema}` },
          },
        },
      }),
});

const userIdParameter = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
} as const;

const searchParameter = {
  name: 'search',
  in: 'query',
  required: false,
  description: 'Busca coincidencias parciales en usuario o nombre visible.',
  schema: { type: 'string', maxLength: 64 },
} as const;

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Checador API',
    version: '0.8.0',
    description:
      'API de mismo origen. Usa sesiones PostgreSQL mediante cookie y protección CSRF en operaciones mutantes.',
  },
  servers: [{ url: '/', description: 'Mismo origen que la aplicación web' }],
  tags: [
    { name: 'Health', description: 'Estado del proceso y sus dependencias.' },
    { name: 'Documentation', description: 'Contrato HTTP publicado por el backend.' },
    { name: 'Authentication', description: 'Sesión, CSRF y contraseñas.' },
    { name: 'Users', description: 'Administración de cuentas; requiere ADMIN.' },
    ...phase3Tags,
    ...phase4Tags,
    ...phase6Tags,
    ...phase7Tags,
  ],
  paths: {
    ...phase3Paths,
    ...overtimePaths,
    ...pushPaths,
    ...phase4Paths,
    ...phase6Paths,
    ...phase7Paths,
    ...evidencePaths,
    '/api/openapi.json': {
      get: {
        tags: ['Documentation'],
        summary: 'Obtener la especificación OpenAPI',
        security: [],
        responses: {
          '200': {
            description: 'Especificación OpenAPI 3.1 de los endpoints implementados',
            content: {
              'application/json': { schema: { type: 'object' } },
            },
          },
        },
      },
    },
    '/api/health/live': {
      get: {
        tags: ['Health'],
        summary: 'Comprobar que el proceso HTTP responde',
        security: [],
        responses: { '200': response('Proceso disponible', 'HealthResponse') },
      },
    },
    '/api/health/ready': {
      get: {
        tags: ['Health'],
        summary: 'Comprobar PostgreSQL y la clave de firma',
        security: [],
        responses: {
          '200': response('Dependencias disponibles', 'ReadinessResponse'),
          '503': response('Base de datos o firma no disponible', 'ReadinessResponse'),
        },
      },
    },
    '/api/auth/csrf': {
      get: {
        tags: ['Authentication'],
        summary: 'Obtener token CSRF',
        description:
          'Inicializa la sesión anónima si es necesario. Conservar la cookie y enviar el token en x-csrf-token.',
        security: [],
        responses: { '200': response('Token creado', 'CsrfResponse') },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Iniciar sesión',
        security: [{ csrf: [] }],
        requestBody: jsonBody('LoginRequest'),
        responses: {
          '200': response('Sesión iniciada', 'AuthenticatedSession'),
          '400': response('Solicitud inválida', 'ApiError'),
          '401': response('Credenciales inválidas', 'ApiError'),
          '403': response('Token CSRF inválido', 'ApiError'),
          '429': response('Límite de intentos excedido', 'ApiError'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Authentication'],
        summary: 'Cerrar sesión',
        security: [{ cookieAuth: [], csrf: [] }],
        responses: {
          '204': response('Sesión cerrada'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Token CSRF inválido', 'ApiError'),
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Consultar sesión actual',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': response('Sesión actual', 'AuthenticatedSession'),
          '401': response('Sin sesión', 'ApiError'),
        },
      },
    },
    '/api/auth/change-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Cambiar contraseña propia',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('ChangePasswordRequest'),
        responses: {
          '200': response('Contraseña modificada', 'AuthenticatedSession'),
          '400': response('Contraseña actual inválida', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Token CSRF inválido', 'ApiError'),
        },
      },
    },
    '/api/users': {
      get: {
        tags: ['Users'],
        summary: 'Listar cuentas',
        description: 'Listado actualmente no paginado. Requiere rol ADMIN.',
        parameters: [searchParameter],
        security: [{ cookieAuth: [] }],
        responses: {
          '200': response('Listado', 'UserListResponse'),
          '400': response('Filtro inválido', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente o cambio de contraseña requerido', 'ApiError'),
        },
      },
      post: {
        tags: ['Users'],
        summary: 'Crear cuenta',
        description: 'Crea una cuenta con contraseña temporal. Requiere rol ADMIN.',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('CreateUserRequest'),
        responses: {
          '201': response('Cuenta creada', 'PublicUser'),
          '400': response('Solicitud inválida', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente o token CSRF inválido', 'ApiError'),
          '409': response('El nombre de usuario ya existe', 'ApiError'),
        },
      },
    },
    '/api/users/{id}': {
      parameters: [userIdParameter],
      get: {
        tags: ['Users'],
        summary: 'Consultar cuenta',
        description: 'Requiere rol ADMIN.',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': response('Cuenta', 'PublicUser'),
          '400': response('Identificador inválido', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente', 'ApiError'),
          '404': response('Cuenta no encontrada', 'ApiError'),
        },
      },
      patch: {
        tags: ['Users'],
        summary: 'Modificar cuenta',
        description:
          'Modifica nombre, estado o roles. Protege al último ADMIN habilitado. Requiere ADMIN.',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('UpdateUserRequest'),
        responses: {
          '200': response('Cuenta modificada', 'PublicUser'),
          '400': response('Solicitud inválida', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente o token CSRF inválido', 'ApiError'),
          '404': response('Cuenta no encontrada', 'ApiError'),
          '409': response('Operación incompatible con las reglas administrativas', 'ApiError'),
        },
      },
    },
    '/api/users/{id}/reset-password': {
      parameters: [userIdParameter],
      post: {
        tags: ['Users'],
        summary: 'Restablecer contraseña',
        description: 'Establece una credencial temporal y revoca sesiones. Requiere ADMIN.',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('ResetPasswordRequest'),
        responses: {
          '204': response('Contraseña restablecida'),
          '400': response('Solicitud inválida', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente o token CSRF inválido', 'ApiError'),
          '404': response('Cuenta no encontrada', 'ApiError'),
        },
      },
    },
    '/api/users/{id}/revoke-sessions': {
      parameters: [userIdParameter],
      post: {
        tags: ['Users'],
        summary: 'Revocar sesiones',
        description: 'Revoca todas las sesiones de la cuenta. Requiere ADMIN.',
        security: [{ cookieAuth: [], csrf: [] }],
        responses: {
          '204': response('Sesiones revocadas'),
          '400': response('Identificador inválido', 'ApiError'),
          '401': response('Sesión ausente o expirada', 'ApiError'),
          '403': response('Rol insuficiente o token CSRF inválido', 'ApiError'),
          '404': response('Cuenta no encontrada', 'ApiError'),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'checador.sid',
        description: 'Nombre predeterminado; HttpOnly, SameSite=Lax y Secure en producción.',
      },
      csrf: {
        type: 'apiKey',
        in: 'header',
        name: 'x-csrf-token',
        description: 'Token sincronizado obtenido de /api/auth/csrf o de la sesión autenticada.',
      },
    },
    schemas: {
      ApiError: json(apiErrorSchema),
      AuthenticatedSession: json(authenticatedSessionSchema),
      ChangePasswordRequest: json(changePasswordRequestSchema),
      CreateUserRequest: json(createUserRequestSchema),
      CsrfResponse: json(csrfResponseSchema),
      HealthResponse: json(healthResponseSchema),
      LoginRequest: json(loginRequestSchema),
      PublicUser: json(publicUserSchema),
      ReadinessResponse: json(readinessResponseSchema),
      ResetPasswordRequest: json(resetPasswordRequestSchema),
      UpdateUserRequest: json(updateUserRequestSchema),
      UserListResponse: json(userListResponseSchema),
      ...phase3Schemas,
      PushMessage:pushMessage,
      ...phase4Schemas,
      ...phase6Schemas,
      ...phase7Schemas,
    },
  },
} as const;
