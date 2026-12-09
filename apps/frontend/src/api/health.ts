import {
  readinessResponseSchema,
  type ReadinessResponse,
} from '@checador/contracts';

export async function getReadiness(
  signal?: AbortSignal,
): Promise<ReadinessResponse> {
  const response = await fetch('/api/health/ready', {
    headers: { Accept: 'application/json' },
    signal: signal ?? null,
  });

  const body: unknown = await response.json();
  const health = readinessResponseSchema.parse(body);

  if (!response.ok) {
    throw new Error('El backend no está listo.');
  }

  return health;
}
