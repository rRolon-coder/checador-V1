import type { ReportFilters, ReportRow, ReportType } from '@checador/contracts';
import { movementPresentation } from './attendance';

export const reportTypes: Array<[ReportType, string]> = [
  ['ATTENDANCE', 'Asistencia'], ['PUNCTUALITY', 'Puntualidad'], ['TEMPORARY_EXITS', 'Salidas temporales'],
  ['INCIDENTS', 'Incidencias'], ['INTERVENTIONS', 'Intervenciones administrativas'], ['MEALS', 'Comidas'],
  ['OVERTIME', 'Horas extra'], ['WEEKLY_SUMMARY', 'Resumen semanal'], ['OVERTIME_ESTIMATES', 'Estimaciones de horas extra'],
];

export const reportColumns: Record<ReportType, string[]> = {
  ATTENDANCE: ['workDate', 'employeeNumber', 'employeeName', 'laborStatus', 'scheduleName', 'dayStatus', 'category', 'durationMinutes', 'durationWithoutTemporaryMinutes', 'reason'],
  PUNCTUALITY: ['workDate', 'employeeNumber', 'employeeName', 'movementType', 'classification', 'effectiveAt', 'origin'],
  TEMPORARY_EXITS: ['workDate', 'employeeNumber', 'employeeName', 'movementType', 'effectiveAt', 'endAt', 'durationMinutes', 'reason'],
  INCIDENTS: ['workDate', 'employeeNumber', 'employeeName', 'category', 'dayStatus', 'interventionAction', 'reason', 'actorName'],
  INTERVENTIONS: ['workDate', 'employeeNumber', 'employeeName', 'interventionAction', 'effectiveAt', 'reason', 'actorName'],
  MEALS: ['workDate', 'employeeNumber', 'employeeName', 'mealStatus', 'effectiveAt', 'endAt', 'durationMinutes'],
  OVERTIME: ['workDate', 'employeeNumber', 'employeeName', 'overtime', 'effectiveAt', 'endAt', 'durationMinutes', 'temporaryDurationMinutes'],
  WEEKLY_SUMMARY: ['weekStart', 'employeeNumber', 'employeeName', 'durationMinutes', 'durationWithoutTemporaryMinutes'],
  OVERTIME_ESTIMATES: ['workDate', 'employeeNumber', 'employeeName', 'overtime', 'effectiveAt', 'endAt', 'durationMinutes', 'hourlyRate', 'amount'],
};

export const reportColumnLabels: Record<string, string> = {
  workDate: 'Fecha', weekStart: 'Semana', employeeNumber: 'Número', employeeName: 'Trabajador', laborStatus: 'Estado laboral',
  scheduleName: 'Horario', zoneId: 'Zona', dayStatus: 'Estado de jornada', category: 'Categoría', movementType: 'Movimiento',
  classification: 'Clasificación', effectiveAt: 'Inicio', endAt: 'Fin', durationMinutes: 'Duración (min)',
  temporaryDurationMinutes: 'Salida temporal (min)', durationWithoutTemporaryMinutes: 'Duración sin salidas (min)', origin: 'Origen',
  interventionAction: 'Intervención', reason: 'Motivo', actorName: 'Responsable', hasInterventions: 'Tiene intervenciones',
  mealStatus: 'Estado de comida', overtime: 'Estado de horas extra', hourlyRate: 'Tarifa por hora', amount: 'Importe',
};

export const reportEnumLabels: Record<string, string> = {
  ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo', OPEN: 'Abierta', COMPLETED: 'Completada', INCOMPLETE: 'Incompleta',
  ON_TIME: 'A tiempo', LATE: 'Retardo', EARLY: 'Salida anticipada', AFTER_SCHEDULE: 'Después del horario', ORDINARY: 'Ordinario',
  ADMINISTRATIVE: 'Administrativo', ATTENDANCE: 'Asistencia', JUSTIFIED_ABSENCE: 'Ausencia justificada', INVALIDATED: 'Invalidada',
  WORKDAY_WITH_RECORD: 'Jornada con registro', WORKDAY_NO_RECORD: 'Jornada sin registro', JUSTIFIED: 'Justificada', NOT_EMPLOYED: 'No contratado',
  NOT_ACTIVE: 'No activo', NO_SCHEDULE: 'Sin horario', REST_DAY: 'Descanso', FUTURE: 'Futura', CURRENT_IN_PROGRESS: 'En curso',
  PENDING: 'Pendiente', STARTED: 'Iniciada', MISSED: 'Omitida', AUTO_CLOSED: 'Cerrada automáticamente',
};

export function displayReportValue(key: string, value: unknown, timezone?: string, row?: ReportRow): string {
  if (value === null || value === undefined || value === '') {
    if (['durationMinutes', 'temporaryDurationMinutes', 'durationWithoutTemporaryMinutes'].includes(key) && row?.durationKnown === false) return 'Desconocida';
    return '—';
  }
  if ((key === 'effectiveAt' || key === 'endAt') && typeof value === 'string') return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(new Date(value));
  if (key === 'overtime' && typeof value === 'object' && value !== null && 'status' in value) {
    const status = String((value as { status: string }).status);
    return reportEnumLabels[status] ?? status;
  }
  if (key === 'movementType' && typeof value === 'string' && value in movementPresentation) return movementPresentation[value as keyof typeof movementPresentation].label;
  if (typeof value === 'string' && value in reportEnumLabels) return reportEnumLabels[value] ?? value;
  if (key === 'hasInterventions' && typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return `${value}`;
  return '—';
}

export type ExportCell = { value: string | number | boolean | Date | null; kind: 'text' | 'date' | 'duration' | 'currency' | 'number' | 'unknown' | 'empty' };

function localDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const yearText = match?.[1];
  const monthText = match?.[2];
  const dayText = match?.[3];
  if (yearText === undefined || monthText === undefined || dayText === undefined) {
    throw new Error('La fecha del reporte no tiene un formato válido.');
  }
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error('La fecha del reporte no es válida.');
  }
  return date;
}

export function exportCellValue(key: string, row: ReportRow, timezone?: string): ExportCell {
  const raw = row[key as keyof ReportRow];
  if (raw === null || raw === undefined || raw === '') {
    if (['durationMinutes', 'temporaryDurationMinutes', 'durationWithoutTemporaryMinutes'].includes(key) && !row.durationKnown) return { value: 'Desconocida', kind: 'unknown' };
    return { value: 'No aplica', kind: 'empty' };
  }
  if (key === 'workDate' || key === 'weekStart') return { value: localDate(String(raw)), kind: 'date' };
  if (key === 'effectiveAt' || key === 'endAt') return { value: new Date(String(raw)), kind: 'date' };
  if (['durationMinutes', 'temporaryDurationMinutes', 'durationWithoutTemporaryMinutes'].includes(key) && typeof raw === 'number') return { value: raw / 1440, kind: 'duration' };
  if ((key === 'hourlyRate' || key === 'amount') && typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) return { value: Number(raw), kind: 'currency' };
  if (typeof raw === 'number') return { value: raw, kind: 'number' };
  return { value: displayReportValue(key, raw, timezone, row), kind: 'text' };
}

export function reportTitle(type: ReportType): string { return reportTypes.find(([value]) => value === type)?.[1] ?? 'Reporte'; }
export function formatReportPeriod(filters: Pick<ReportFilters, 'from' | 'to'>): string { return filters.from === filters.to ? filters.from : `${filters.from} al ${filters.to}`; }
