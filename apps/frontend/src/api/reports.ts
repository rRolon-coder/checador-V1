import {
  apiErrorSchema,
  reportExportQuerySchema,
  reportFiltersSchema,
  reportListQuerySchema,
  reportListResponseSchema,
  reportTypeSchema,
  type ReportFilters,
  type ReportListQuery,
  type ReportType,
} from '@checador/contracts';
import { ApiClientError, apiRequest } from './client';

export const reportsKeys = {
  all: ['admin-reports'] as const,
  list: (type: ReportType, query: ReportListQuery) => ['admin-reports', type, query] as const,
};

function queryString(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') params.set(key, String(value));
  return params.toString();
}

export async function getReport(type: ReportType, input: ReportListQuery) {
  const parsedType = reportTypeSchema.parse(type);
  const query = reportListQuerySchema.parse(input);
  return reportListResponseSchema.parse(await apiRequest(`/api/analytics/reports/${parsedType}?${queryString(query)}`, { notifyAuthFailure: true }));
}

function safeFilename(disposition: string) {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const filename = encoded ? decodeURIComponent(encoded) : /filename="([^"]+)"/i.exec(disposition)?.[1] ?? /filename=([^;\s]+)/i.exec(disposition)?.[1];
  if (!filename || /[/\\]/.test(filename) || Array.from(filename).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
    throw new Error('La respuesta no contiene un nombre de archivo válido. No se inició la descarga.');
  }
  return filename;
}

export async function exportReport(type: ReportType, input: ReportFilters, format: 'pdf' | 'xlsx', csrfToken: string) {
  const parsedType = reportTypeSchema.parse(type);
  const query = reportExportQuerySchema.parse({ ...input, format });
  const response = await fetch(`/api/analytics/reports/${parsedType}/export?${queryString(query)}`, {
    credentials: 'same-origin', cache: 'no-store', headers: { Accept: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x-csrf-token': csrfToken },
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('checador:session-expired'));
    const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new ApiClientError(response.status, parsed.success ? parsed.data : { code: 'UNEXPECTED_RESPONSE', message: response.status === 403 ? 'No tienes autorización para exportar este reporte.' : 'No fue posible exportar el reporte. Intenta nuevamente.', requestId: response.headers.get('x-request-id') ?? 'unknown' });
  }
  const expectedType = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== expectedType) throw new Error('El servidor no devolvió el formato solicitado. No se inició la descarga.');
  const filename = safeFilename(response.headers.get('content-disposition') ?? '');
  const blob = await response.blob();
  if (blob.size === 0) throw new Error('El archivo recibido está vacío. No se inició la descarga.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try { link.href = url; link.download = filename; document.body.append(link); link.click(); } finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000); }
  return filename;
}

export function validateReportFilters(input: unknown) {
  return reportFiltersSchema.safeParse(input);
}
