export const phase5Tags = [
  {
    name: 'WhatsApp Webhook',
    description:
      'Webhook técnico de Meta. No es un endpoint de checado para clientes web.',
  },
];

const webhookError = {
  description: 'La verificación, firma o estructura del webhook no es válida.',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
};

export const phase5Paths: Record<string, unknown> = {
  '/api/webhooks/whatsapp': {
    get: {
      tags: ['WhatsApp Webhook'],
      summary: 'Verificar el webhook de Meta',
      description:
        'Meta invoca este endpoint durante la suscripción. El token se compara sin devolverlo.',
      security: [],
      parameters: [
        { name: 'hub.mode', in: 'query', required: true, schema: { type: 'string', const: 'subscribe' } },
        { name: 'hub.challenge', in: 'query', required: true, schema: { type: 'string' } },
        { name: 'hub.verify_token', in: 'query', required: true, schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: 'Challenge devuelto como texto plano.' },
        '403': webhookError,
      },
    },
    post: {
      tags: ['WhatsApp Webhook'],
      summary: 'Recibir notificaciones de WhatsApp Cloud API',
      description:
        'Valida X-Hub-Signature-256 sobre los bytes originales. Persiste y deduplica mensajes antes de responder; los procesa de forma asíncrona.',
      security: [],
      parameters: [
        {
          name: 'X-Hub-Signature-256',
          in: 'header',
          required: true,
          schema: { type: 'string', pattern: '^sha256=[0-9a-f]{64}$' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: true },
          },
        },
      },
      responses: {
        '200': {
          description: 'Lote aceptado y mensajes válidos persistidos.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['received', 'inserted'],
                properties: {
                  received: { type: 'boolean', const: true },
                  inserted: { type: 'integer', minimum: 0 },
                },
              },
              example: { received: true, inserted: 1 },
            },
          },
        },
        '400': webhookError,
        '401': webhookError,
      },
    },
  },
};

