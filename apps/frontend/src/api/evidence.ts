import { apiErrorSchema, extractionPageSchema, extractionSchema, type Extraction } from '@checador/contracts';
import { apiRequest, ApiClientError } from './client';

export const evidenceKeys = {
  all: ['evidence'] as const,
  exports: (page: number, pageSize = 20) => ['evidence', 'exports', page, pageSize] as const,
};

export async function getEvidenceExports(page = 1, pageSize = 20) {
  return extractionPageSchema.parse(await apiRequest(`/api/evidence/exports?page=${page}&pageSize=${pageSize}`, { notifyAuthFailure: true }));
}

export function extractionForDates(from: string, to: string): Extraction {
  if (Boolean(from) !== Boolean(to)) throw new Error('Selecciona ambas fechas o deja las dos vacías. No se admiten periodos con una sola fecha.');
  const result = extractionSchema.safeParse(from || to ? { report: { from, to } } : {});
  if (!result.success) throw new Error('Revisa las fechas: el inicio debe ser anterior o igual al final y el periodo no puede superar 367 días inclusivos.');
  return result.data;
}

export async function extractEvidence(input: Extraction, csrfToken: string, onReceiving: () => void) {
  // This endpoint is binary; keep the existing JSON client behavior unchanged.
  const response = await fetch('/api/evidence/exports', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/zip', 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify(extractionSchema.parse(input)),
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('checador:session-expired'));
    const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new ApiClientError(response.status, parsed.success ? parsed.data : {
      code: 'UNEXPECTED_RESPONSE', message: response.status === 403 ? 'No tienes autorización para extraer evidencia. Revisa tu sesión.' : 'No fue posible extraer la evidencia. Intenta nuevamente.',
      requestId: response.headers.get('x-request-id') ?? 'unknown',
    });
  }
  if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/zip') {
    throw new Error('El servidor no devolvió un archivo ZIP. No se inició la descarga.');
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const filename = encodedName ? decodeURIComponent(encodedName) : /filename="([^"]+)"/i.exec(disposition)?.[1] ?? /filename=([^;\s]+)/i.exec(disposition)?.[1];
  if (!filename || (/[/\\]/.test(filename) || Array.from(filename).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127))) throw new Error('La respuesta no contiene un nombre de archivo válido. No se inició la descarga.');
  onReceiving();
  const blob = await response.blob();
  if (blob.size === 0) throw new Error('El archivo recibido está vacío. No se inició la descarga.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url; link.download = filename;
    document.body.append(link); link.click();
  } finally {
    link.remove();
    // Give the browser time to consume the object URL before releasing its bytes.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
