import { reportFiltersSchema, reportListQuerySchema, reportListResponseSchema, reportTypeSchema, type ReportFilters, type ReportListQuery, type ReportType } from '@checador/contracts';
import { apiRequest } from './client';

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

const reportFileLabels: Record<ReportType, string> = {
  ATTENDANCE: 'Asistencia', PUNCTUALITY: 'Puntualidad', TEMPORARY_EXITS: 'Salidas_Temporales', INCIDENTS: 'Incidencias',
  INTERVENTIONS: 'Intervenciones_Administrativas', MEALS: 'Comidas', OVERTIME: 'Horas_Extra', WEEKLY_SUMMARY: 'Resumen_Semanal',
  OVERTIME_ESTIMATES: 'Estimaciones_Horas_Extra',
};

function todayLocalDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function reportFilename(type: ReportType, input: Pick<ReportFilters, 'from' | 'to'>, format: 'pdf' | 'xlsx') {
  const from = input.from || todayLocalDate();
  const to = input.to || from;
  return `ON_TIME_Reporte_${reportFileLabels[type]}_${from}_al_${to}.${format}`;
}

type ReportPage = Awaited<ReturnType<typeof getReport>>;
type ExportProgress = (loaded: number, total: number) => void;

/** Recupera todas las páginas de la consulta JSON sin usar el endpoint de exportación del backend. */
export async function getAllReportRows(type: ReportType, filters: ReportFilters, onProgress?: ExportProgress): Promise<ReportPage> {
  const first = await getReport(type, { ...filters, page: 1, pageSize: 100 });
  onProgress?.(first.items.length, first.total);
  if (first.total === 0) return first;

  const totalPages = Math.ceil(first.total / first.pageSize);
  const pages = new Map<number, ReportPage>([[1, first]]);
  const concurrency = 3;
  for (let start = 2; start <= totalPages; start += concurrency) {
    const pageNumbers = Array.from({ length: Math.min(concurrency, totalPages - start + 1) }, (_, index) => start + index);
    const responses = await Promise.all(pageNumbers.map((page) => getReport(type, { ...filters, page, pageSize: 100 })));
    responses.forEach((response, index) => {
      const page = pageNumbers[index];
      if (page === undefined) throw new Error('La respuesta de paginación no es consistente. No se generó el archivo.');
      pages.set(page, response);
    });
    const loaded = [...pages.values()].reduce((count, response) => count + response.items.length, 0);
    onProgress?.(loaded, first.total);
  }

  const responsesInOrder = [...pages.entries()].sort(([a], [b]) => a - b);
  for (const [requestedPage, response] of responsesInOrder) {
    if (response.page !== requestedPage || response.items.length > response.pageSize) throw new Error('La respuesta de paginación no es consistente. No se generó el archivo.');
    if (response.total !== first.total || response.reportType !== first.reportType || response.view !== first.view || response.from !== first.from || response.to !== first.to || response.timezone !== first.timezone) {
      throw new Error('Los resultados cambiaron mientras se preparaba la exportación. Vuelve a consultar e inténtalo de nuevo.');
    }
  }
  const allItems = responsesInOrder.flatMap(([, response]) => response.items).sort((a, b) => a.employeeName.localeCompare(b.employeeName, 'es-MX') || a.workDate.localeCompare(b.workDate) || (a.effectiveAt ?? '').localeCompare(b.effectiveAt ?? '') || a.rowId.localeCompare(b.rowId));
  const rowIds = new Set<string>();
  for (const row of allItems) {
    if (row.reportType !== type) throw new Error('La respuesta contiene registros de otro reporte. No se generó el archivo.');
    if (rowIds.has(row.rowId)) throw new Error('Se detectaron registros duplicados. No se generó el archivo.');
    rowIds.add(row.rowId);
  }
  if (allItems.length !== first.total) throw new Error('No se recuperaron todos los registros del reporte. No se generó el archivo.');
  return { ...first, page: 1, pageSize: allItems.length || 100, items: allItems };
}

export function validateReportFilters(input: unknown) {
  return reportFiltersSchema.safeParse(input);
}
