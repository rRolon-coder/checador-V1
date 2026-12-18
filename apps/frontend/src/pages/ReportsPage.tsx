import { useMutation, useQuery } from '@tanstack/react-query';
import { reportListQuerySchema, type ReportRow } from '@checador/contracts';
import { useMemo, useState } from 'react';
import { listEmployees } from '../api/employees';
import { listSchedules, listZones } from '../api/employeeManagement';
import { exportReport, getReport, reportsKeys, validateReportFilters } from '../api/reports';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import entriesIcon from '../assets/icons/registered entries.svg';
import departuresIcon from '../assets/icons/departures.svg';
import searchIcon from '../assets/icons/search.svg';
import filterIcon from '../assets/icons/clarity_filter-solid.svg';
import downloadIcon from '../assets/icons/file-download.svg';
import { movementPresentation } from '../presentation/attendance';
import './ReportsPage.css';
import { CustomSelect } from '../components/forms/CustomSelect';

type ReportType = ReportRow['reportType'];
type Draft = { from: string; to: string; employeeId: string; scheduleId: string; zoneId: string; laborStatus: string; dayStatus: string; classification: string; interventionAction: string; view: 'EFFECTIVE' | 'ORIGINAL' };
const reportTypes: Array<[ReportType, string]> = [['ATTENDANCE', 'Asistencia'], ['PUNCTUALITY', 'Puntualidad'], ['TEMPORARY_EXITS', 'Salidas temporales'], ['INCIDENTS', 'Incidencias'], ['INTERVENTIONS', 'Intervenciones administrativas'], ['MEALS', 'Comidas'], ['OVERTIME', 'Horas extra'], ['WEEKLY_SUMMARY', 'Resumen semanal'], ['OVERTIME_ESTIMATES', 'Estimaciones de horas extra']];
const reportIcons: Record<ReportType, string> = { ATTENDANCE: entriesIcon, PUNCTUALITY: searchIcon, TEMPORARY_EXITS: departuresIcon, INCIDENTS: filterIcon, INTERVENTIONS: downloadIcon, MEALS: filterIcon, OVERTIME: entriesIcon, WEEKLY_SUMMARY: searchIcon, OVERTIME_ESTIMATES: downloadIcon };
const labels: Record<string, string> = { workDate: 'Fecha', weekStart: 'Semana', employeeNumber: 'Número', employeeName: 'Trabajador', laborStatus: 'Estado laboral', scheduleName: 'Horario', zoneId: 'Zona', dayStatus: 'Estado de jornada', category: 'Categoría', movementType: 'Movimiento', classification: 'Clasificación', effectiveAt: 'Inicio', endAt: 'Fin', durationMinutes: 'Duración (min)', temporaryDurationMinutes: 'Salida temporal (min)', durationWithoutTemporaryMinutes: 'Duración sin salidas (min)', origin: 'Origen', interventionAction: 'Intervención', reason: 'Motivo', actorName: 'Responsable', hasInterventions: 'Tiene intervenciones', mealStatus: 'Estado de comida', overtime: 'Estado de horas extra', hourlyRate: 'Tarifa por hora', amount: 'Importe' };
const columns: Record<ReportType, string[]> = {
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
const initialDraft: Draft = { from: '', to: '', employeeId: '', scheduleId: '', zoneId: '', laborStatus: '', dayStatus: '', classification: '', interventionAction: '', view: 'EFFECTIVE' };

const enumLabels: Record<string, string> = {
  ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo',
  OPEN: 'Abierta', COMPLETED: 'Completada', INCOMPLETE: 'Incompleta',
  ON_TIME: 'A tiempo', LATE: 'Retardo', EARLY: 'Salida anticipada', AFTER_SCHEDULE: 'Después del horario',
  ORDINARY: 'Ordinario', ADMINISTRATIVE: 'Administrativo',
  ATTENDANCE: 'Asistencia', JUSTIFIED_ABSENCE: 'Ausencia justificada', INVALIDATED: 'Invalidada',
  WORKDAY_WITH_RECORD: 'Jornada con registro', WORKDAY_NO_RECORD: 'Jornada sin registro', JUSTIFIED: 'Justificada',
  NOT_EMPLOYED: 'No contratado', NOT_ACTIVE: 'No activo', NO_SCHEDULE: 'Sin horario', REST_DAY: 'Descanso',
  FUTURE: 'Futura', CURRENT_IN_PROGRESS: 'En curso',
  PENDING: 'Pendiente', STARTED: 'Iniciada', MISSED: 'Omitida',
  AUTO_CLOSED: 'Cerrada automáticamente',
};

function displayValue(key: string, value: unknown, timezone?: string, row?: ReportRow) {
  if (value === null || value === undefined || value === '') {
    if (['durationMinutes', 'temporaryDurationMinutes', 'durationWithoutTemporaryMinutes'].includes(key) && row?.durationKnown === false) return 'Desconocida';
    return '—';
  }
  if ((key === 'effectiveAt' || key === 'endAt') && typeof value === 'string') {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(new Date(value));
  }
  if (key === 'overtime' && typeof value === 'object' && value !== null && 'status' in value) {
    return enumLabels[String((value as { status: string }).status)] ?? String((value as { status: string }).status);
  }
  if (key === 'movementType' && typeof value === 'string' && value in movementPresentation) return movementPresentation[value as keyof typeof movementPresentation].label;
  if (typeof value === 'string' && value in enumLabels) return enumLabels[value];
  if (key === 'hasInterventions' && typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return `${value}`;
  return '—';
}

export function ReportsPage() {
  const auth = useAuth();
  const [type, setType] = useState<ReportType>('ATTENDANCE');
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [applied, setApplied] = useState<Draft | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [formError, setFormError] = useState<string | null>(null);
  const employees = useQuery({ queryKey: ['employee-management', 'employees', 'catalog'], queryFn: listEmployees, retry: false });
  const schedules = useQuery({ queryKey: ['employee-management', 'schedules', 'catalog'], queryFn: listSchedules, retry: false });
  const zones = useQuery({ queryKey: ['employee-management', 'zones', 'catalog'], queryFn: listZones, retry: false });
  const reportQuery = useMemo(() => {
    if (!applied) return null;
    const parsed = reportListQuerySchema.safeParse({ from: applied.from, to: applied.to, employeeId: applied.employeeId || undefined, scheduleId: applied.scheduleId || undefined, zoneId: applied.zoneId || undefined, laborStatus: applied.laborStatus || undefined, dayStatus: applied.dayStatus || undefined, classification: applied.classification || undefined, interventionAction: applied.interventionAction || undefined, view: applied.view, page, pageSize: 20 });
    return parsed.success ? parsed.data : null;
  }, [applied, page]);
  const report = useQuery({ queryKey: reportQuery ? reportsKeys.list(type, reportQuery) : ['admin-reports', 'idle'], queryFn: () => getReport(type, reportQuery!), enabled: reportQuery !== null, retry: false });
  const download = useMutation({ mutationFn: (format: 'pdf' | 'xlsx') => { const query = reportQuery!; return exportReport(type, { from: query.from, to: query.to, employeeId: query.employeeId, scheduleId: query.scheduleId, zoneId: query.zoneId, laborStatus: query.laborStatus, dayStatus: query.dayStatus, classification: query.classification, interventionAction: query.interventionAction, view: query.view }, format, auth.session!.csrfToken); } });

  function update(key: keyof Draft, value: string) { setDraft((current) => ({ ...current, [key]: value })); }
  function applyFilters(event: React.FormEvent) {
    event.preventDefault();
    const parsed = validateReportFilters({ ...draft, employeeId: draft.employeeId || undefined, scheduleId: draft.scheduleId || undefined, zoneId: draft.zoneId || undefined, laborStatus: draft.laborStatus || undefined, dayStatus: draft.dayStatus || undefined, classification: draft.classification || undefined, interventionAction: draft.interventionAction || undefined });
    if (!parsed.success) { setFormError(parsed.error.issues[0]?.message ?? 'Revisa los filtros.'); return; }
    setFormError(null); setPage(1); setApplied(draft);
  }
  function changeType(value: ReportType) { setType(value); setApplied(null); setPage(1); setFormError(null); download.reset(); }
  function clearFilters() { setDraft(initialDraft); setApplied(null); setPage(1); setFormError(null); setAdvancedOpen(false); download.reset(); }
  const totalPages = report.data ? Math.max(1, Math.ceil(report.data.total / report.data.pageSize)) : 1;
  const catalogError = [employees, schedules, zones].find((query) => query.isError)?.error;

  return <section className="reports-page">
    <div className="reports-heading"><div><h1>Reportes</h1><p>Consulta y descarga los registros de asistencia de tus colaboradores</p></div></div>
    <div className="reports-type-cards" role="tablist" aria-label="Tipo de reporte">{reportTypes.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={type === value} className={type === value ? 'reports-type-card is-selected' : 'reports-type-card'} onClick={() => changeType(value)}><img src={reportIcons[value]} alt="" />{label}</button>)}</div>
    <form className="reports-filters" onSubmit={applyFilters}>
      <h2>Filtros de consulta</h2>
      <div className="reports-primary-fields"><label>Fecha inicial<input type="date" value={draft.from} onChange={(event) => update('from', event.target.value)} required /></label><label>Fecha final<input type="date" value={draft.to} onChange={(event) => update('to', event.target.value)} required /></label><label>Trabajador<CustomSelect value={draft.employeeId} onChange={value => update('employeeId', value)} options={[{ value: '', label: 'Todos' }, ...(employees.data?.map(employee => ({ value: employee.id, label: `${employee.employeeNumber} · ${employee.fullName}` })) ?? [])]} /></label></div>
      {advancedOpen ? <div className="reports-advanced-fields">
        <label>Horario laboral<CustomSelect value={draft.scheduleId} onChange={value => update('scheduleId', value)} options={[{ value: '', label: 'Todos' }, ...(schedules.data?.map(schedule => ({ value: schedule.id, label: schedule.currentVersion?.name ?? schedule.id })) ?? [])]} /></label>
        <label>Zona autorizada<CustomSelect value={draft.zoneId} onChange={value => update('zoneId', value)} options={[{ value: '', label: 'Todas' }, ...(zones.data?.map(zone => ({ value: zone.id, label: zone.currentVersion?.name ?? zone.id })) ?? [])]} /></label>
        <label>Estado laboral<CustomSelect value={draft.laborStatus} onChange={value => update('laborStatus', value)} options={[{ value: '', label: 'Todos' }, { value: 'ACTIVE', label: 'Activo' }, { value: 'SUSPENDED', label: 'Suspendido' }, { value: 'INACTIVE', label: 'Inactivo' }]} /></label>
        <label>Estado de jornada<CustomSelect value={draft.dayStatus} onChange={value => update('dayStatus', value)} options={[{ value: '', label: 'Todos' }, { value: 'OPEN', label: 'Abierta' }, { value: 'COMPLETED', label: 'Completada' }, { value: 'INCOMPLETE', label: 'Incompleta' }]} /></label>
        <label>Clasificación<CustomSelect value={draft.classification} onChange={value => update('classification', value)} options={[{ value: '', label: 'Todas' }, { value: 'ON_TIME', label: 'A tiempo' }, { value: 'LATE', label: 'Retardo' }, { value: 'EARLY', label: 'Salida anticipada' }, { value: 'AFTER_SCHEDULE', label: 'Después del horario' }]} /></label>
        <label>Intervención<CustomSelect value={draft.interventionAction} onChange={value => update('interventionAction', value)} options={[{ value: '', label: 'Todas' }, { value: 'JUSTIFY', label: 'Justificar' }, { value: 'COMPLETE', label: 'Completar' }, { value: 'CORRECT', label: 'Corregir' }, { value: 'INVALIDATE', label: 'Invalidar' }]} /></label>
        <label>Vista<CustomSelect value={draft.view} onChange={value => update('view', value)} options={[{ value: 'EFFECTIVE', label: 'Efectiva' }, { value: 'ORIGINAL', label: 'Original' }]} /></label>
      </div> : null}
      <div className="reports-filter-actions"><button className="reports-more-button" type="button" onClick={() => setAdvancedOpen((current) => !current)}><img src={filterIcon} alt="" />{advancedOpen ? 'Ocultar filtros' : 'Más filtros'}{Object.values(draft).filter((value, index) => index > 2 && value && value !== 'EFFECTIVE').length ? <b>{Object.values(draft).filter((value, index) => index > 2 && value && value !== 'EFFECTIVE').length}</b> : null}<span className={advancedOpen ? 'reports-chevron is-open' : 'reports-chevron'} aria-hidden="true" /></button><button className="reports-clear-button" type="button" onClick={clearFilters}>Limpiar filtros</button><button className="admin-primary-button" type="submit"><img src={searchIcon} alt="" />Consultar</button></div>
    </form>
    {formError ? <p className="reports-message reports-error" role="alert">{formError}</p> : null}
    {catalogError ? <p className="reports-message reports-error" role="alert">No fue posible cargar uno o más catálogos de filtros. Puedes consultar sin ese filtro.</p> : null}
    {download.isError ? <p className="reports-message reports-error" role="alert">{download.error instanceof ApiClientError ? download.error.message : download.error instanceof Error ? download.error.message : 'No fue posible descargar el reporte.'}</p> : null}
    {download.isSuccess ? <p className="reports-message reports-success" role="status">Descarga iniciada: {download.data}</p> : null}
    <div className="reports-results">
      <div className="reports-results-heading"><h2>{reportTypes.find(([value]) => value === type)?.[1]}{report.data ? <small> · {report.data.total} resultados</small> : null}</h2><div className="reports-export-actions"><button className="admin-secondary-button" type="button" disabled={!report.data || download.isPending} onClick={() => download.mutate('pdf')}><img src={downloadIcon} alt="" />{download.isPending ? 'Preparando…' : 'Exportar PDF'}</button><button className="admin-secondary-button" type="button" disabled={!report.data || download.isPending} onClick={() => download.mutate('xlsx')}><img src={downloadIcon} alt="" />Exportar Excel</button></div></div>
      {report.isLoading ? <p className="reports-message" role="status">Cargando reporte…</p> : null}
      {report.isError ? <p className="reports-message reports-error" role="alert">{report.error instanceof ApiClientError ? report.error.message : 'No fue posible consultar el reporte.'}</p> : null}
      {!applied ? <div className="reports-empty-state"><img src={searchIcon} alt="" /><h3>Consulta tu primer reporte</h3><p>Selecciona un periodo y pulsa Consultar para visualizar los resultados</p></div> : null}
      {report.data && report.data.items.length === 0 ? <p className="reports-message">No se encontraron registros para los filtros seleccionados.</p> : null}
      {report.data && report.data.items.length > 0 ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr>{columns[type].map((column) => <th key={column}>{labels[column] ?? column}</th>)}</tr></thead><tbody>{report.data.items.map((row) => <tr key={row.rowId}>{columns[type].map((column) => <td key={column}>{displayValue(column, row[column as keyof typeof row], report.data?.timezone, row)}</td>)}</tr>)}</tbody></table></div> : null}
      {report.data && report.data.total > report.data.pageSize ? <div className="reports-pagination"><button className="reports-page-button" type="button" disabled={page <= 1 || report.isFetching} onClick={() => setPage((current) => current - 1)} aria-label="Página anterior">←</button><span>Página {report.data.page} de {totalPages}</span><button className="reports-page-button" type="button" disabled={page >= totalPages || report.isFetching} onClick={() => setPage((current) => current + 1)} aria-label="Página siguiente">→</button></div> : null}
    </div>
  </section>;
}
