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

type ReportType = ReportRow['reportType'];
type Draft = { from: string; to: string; employeeId: string; scheduleId: string; zoneId: string; laborStatus: string; dayStatus: string; classification: string; interventionAction: string; view: 'EFFECTIVE' | 'ORIGINAL' };
const reportTypes: Array<[ReportType, string]> = [['ATTENDANCE', 'Asistencia'], ['PUNCTUALITY', 'Puntualidad'], ['TEMPORARY_EXITS', 'Salidas temporales'], ['INCIDENTS', 'Incidencias'], ['INTERVENTIONS', 'Intervenciones administrativas']];
const reportIcons: Record<ReportType, string> = { ATTENDANCE: entriesIcon, PUNCTUALITY: searchIcon, TEMPORARY_EXITS: departuresIcon, INCIDENTS: filterIcon, INTERVENTIONS: downloadIcon };
const labels: Record<string, string> = { workDate: 'Fecha', employeeNumber: 'Número', employeeName: 'Trabajador', laborStatus: 'Estado laboral', scheduleName: 'Horario', zoneId: 'Zona', dayStatus: 'Estado de jornada', category: 'Categoría', movementType: 'Movimiento', classification: 'Clasificación', effectiveAt: 'Inicio', endAt: 'Fin', durationMinutes: 'Duración (min)', temporaryDurationMinutes: 'Salida temporal (min)', durationWithoutTemporaryMinutes: 'Duración sin salidas (min)', origin: 'Origen', interventionAction: 'Intervención', reason: 'Motivo', actorName: 'Responsable', hasInterventions: 'Tiene intervenciones' };
const columns: Record<ReportType, string[]> = {
  ATTENDANCE: ['workDate', 'employeeNumber', 'employeeName', 'laborStatus', 'scheduleName', 'dayStatus', 'category', 'durationMinutes', 'durationWithoutTemporaryMinutes', 'reason'],
  PUNCTUALITY: ['workDate', 'employeeNumber', 'employeeName', 'movementType', 'classification', 'effectiveAt', 'origin'],
  TEMPORARY_EXITS: ['workDate', 'employeeNumber', 'employeeName', 'movementType', 'effectiveAt', 'endAt', 'durationMinutes', 'reason'],
  INCIDENTS: ['workDate', 'employeeNumber', 'employeeName', 'category', 'dayStatus', 'interventionAction', 'reason', 'actorName'],
  INTERVENTIONS: ['workDate', 'employeeNumber', 'employeeName', 'interventionAction', 'effectiveAt', 'reason', 'actorName'],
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
};

function displayValue(key: string, value: unknown, timezone?: string, row?: ReportRow) {
  if (value === null || value === undefined || value === '') {
    if (['durationMinutes', 'temporaryDurationMinutes', 'durationWithoutTemporaryMinutes'].includes(key) && row?.durationKnown === false) return 'Desconocida';
    return '—';
  }
  if ((key === 'effectiveAt' || key === 'endAt') && typeof value === 'string') {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone }).format(new Date(value));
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
      <div className="reports-primary-fields"><label>Fecha inicial<input type="date" value={draft.from} onChange={(event) => update('from', event.target.value)} required /></label><label>Fecha final<input type="date" value={draft.to} onChange={(event) => update('to', event.target.value)} required /></label><label>Trabajador<select value={draft.employeeId} onChange={(event) => update('employeeId', event.target.value)}><option value="">Todos</option>{employees.data?.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} · {employee.fullName}</option>)}</select></label></div>
      {advancedOpen ? <div className="reports-advanced-fields">
        <label>Horario laboral<select value={draft.scheduleId} onChange={(event) => update('scheduleId', event.target.value)}><option value="">Todos</option>{schedules.data?.map((schedule) => <option key={schedule.id} value={schedule.id}>{schedule.currentVersion?.name ?? schedule.id}</option>)}</select></label>
        <label>Zona autorizada<select value={draft.zoneId} onChange={(event) => update('zoneId', event.target.value)}><option value="">Todas</option>{zones.data?.map((zone) => <option key={zone.id} value={zone.id}>{zone.currentVersion?.name ?? zone.id}</option>)}</select></label>
        <label>Estado laboral<select value={draft.laborStatus} onChange={(event) => update('laborStatus', event.target.value)}><option value="">Todos</option><option value="ACTIVE">Activo</option><option value="SUSPENDED">Suspendido</option><option value="INACTIVE">Inactivo</option></select></label>
        <label>Estado de jornada<select value={draft.dayStatus} onChange={(event) => update('dayStatus', event.target.value)}><option value="">Todos</option><option value="OPEN">Abierta</option><option value="COMPLETED">Completada</option><option value="INCOMPLETE">Incompleta</option></select></label>
        <label>Clasificación<select value={draft.classification} onChange={(event) => update('classification', event.target.value)}><option value="">Todas</option><option value="ON_TIME">A tiempo</option><option value="LATE">Retardo</option><option value="EARLY">Salida anticipada</option><option value="AFTER_SCHEDULE">Después del horario</option></select></label>
        <label>Intervención<select value={draft.interventionAction} onChange={(event) => update('interventionAction', event.target.value)}><option value="">Todas</option><option value="JUSTIFY">Justificar</option><option value="COMPLETE">Completar</option><option value="CORRECT">Corregir</option><option value="INVALIDATE">Invalidar</option></select></label>
        <label>Vista<select value={draft.view} onChange={(event) => update('view', event.target.value)}><option value="EFFECTIVE">Efectiva</option><option value="ORIGINAL">Original</option></select></label>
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
