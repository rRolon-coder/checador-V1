import {
  apiErrorSchema,
  authenticatedSessionSchema,
  changePasswordRequestSchema,
  createUserRequestSchema,
  csrfResponseSchema,
  loginRequestSchema,
  publicUserSchema,
  resetPasswordRequestSchema,
  updateUserRequestSchema,
  userListResponseSchema,
} from '@checador/contracts';
import { z } from 'zod';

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

export const openApiDocument = {
  openapi: '3.1.0',
  info: { title: 'Checador API', version: '0.1.0' },
  paths: {
    '/api/auth/csrf': {
      get: {
        summary: 'Obtener token CSRF',
        responses: { '200': response('Token creado', 'CsrfResponse') },
      },
    },
    '/api/auth/login': {
      post: {
        summary: 'Iniciar sesión',
        security: [{ csrf: [] }],
        requestBody: jsonBody('LoginRequest'),
        responses: {
          '200': response('Sesión iniciada', 'AuthenticatedSession'),
          '401': response('Credenciales inválidas', 'ApiError'),
          '429': response('Límite de intentos excedido', 'ApiError'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        summary: 'Cerrar sesión',
        security: [{ cookieAuth: [], csrf: [] }],
        responses: { '204': response('Sesión cerrada') },
      },
    },
    '/api/auth/me': {
      get: {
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
        summary: 'Cambiar contraseña propia',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('ChangePasswordRequest'),
        responses: {
          '200': response('Contraseña modificada', 'AuthenticatedSession'),
          '400': response('Contraseña actual inválida', 'ApiError'),
        },
      },
    },
    '/api/users': {
      get: {
        summary: 'Listar cuentas',
        security: [{ cookieAuth: [] }],
        responses: { '200': response('Listado', 'UserListResponse') },
      },
      post: {
        summary: 'Crear cuenta',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('CreateUserRequest'),
        responses: { '201': response('Cuenta creada', 'PublicUser') },
      },
    },
    '/api/users/{id}': {
      parameters: [userIdParameter],
      get: {
        summary: 'Consultar cuenta',
        security: [{ cookieAuth: [] }],
        responses: { '200': response('Cuenta', 'PublicUser') },
      },
      patch: {
        summary: 'Modificar cuenta',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('UpdateUserRequest'),
        responses: { '200': response('Cuenta modificada', 'PublicUser') },
      },
    },
    '/api/users/{id}/reset-password': {
      parameters: [userIdParameter],
      post: {
        summary: 'Restablecer contraseña',
        security: [{ cookieAuth: [], csrf: [] }],
        requestBody: jsonBody('ResetPasswordRequest'),
        responses: { '204': response('Contraseña restablecida') },
      },
    },
    '/api/users/{id}/revoke-sessions': {
      parameters: [userIdParameter],
      post: {
        summary: 'Revocar sesiones',
        security: [{ cookieAuth: [], csrf: [] }],
        responses: { '204': response('Sesiones revocadas') },
      },
    },
  },
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'checador.sid' },
      csrf: { type: 'apiKey', in: 'header', name: 'x-csrf-token' },
    },
    schemas: {
      ApiError: json(apiErrorSchema),
      AuthenticatedSession: json(authenticatedSessionSchema),
      ChangePasswordRequest: json(changePasswordRequestSchema),
      CreateUserRequest: json(createUserRequestSchema),
      CsrfResponse: json(csrfResponseSchema),
      LoginRequest: json(loginRequestSchema),
      PublicUser: json(publicUserSchema),
      ResetPasswordRequest: json(resetPasswordRequestSchema),
      UpdateUserRequest: json(updateUserRequestSchema),
      UserListResponse: json(userListResponseSchema),
    },
  },
} as const;
