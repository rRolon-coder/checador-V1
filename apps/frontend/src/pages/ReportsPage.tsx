import { useMutation, useQuery } from '@tanstack/react-query';
import { reportListQuerySchema, type ReportFilters, type ReportRow, type ReportType } from '@checador/contracts';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { listEmployees } from '../api/employees';
import { listSchedules, listZones } from '../api/employeeManagement';
import { getAllReportRows, getReport, reportsKeys, validateReportFilters } from '../api/reports';
import { ApiClientError } from '../api/client';
import attendanceIcon from '../assets/icons/reports/attendance.svg';
import punctualityIcon from '../assets/icons/reports/punctuality.svg';
import departuresIcon from '../assets/icons/reports/temporary-exits.svg';
import incidentsIcon from '../assets/icons/reports/incidents.svg';
import interventionsIcon from '../assets/icons/reports/interventions.svg';
import mealsIcon from '../assets/icons/reports/meals.svg';
import overtimeIcon from '../assets/icons/reports/overtime.svg';
import weeklySummaryIcon from '../assets/icons/reports/weekly-summary.svg';
import overtimeEstimatesIcon from '../assets/icons/reports/overtime-estimates.svg';
import searchIcon from '../assets/icons/search.svg';
import filterIcon from '../assets/icons/clarity_filter-solid.svg';
import cleanIcon from '../assets/icons/streamline-sharp_clean-broom-wipe-solid.svg';
import downloadIcon from '../assets/icons/file-download.svg';
import pdfIcon from '../assets/icons/reports/pdf.svg';
import excelIcon from '../assets/icons/reports/excel.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import rangeSeparator from '../assets/icons/date-range-separator.svg';
import chevronIcon from '../assets/icons/chevron-down.svg';
import { displayReportValue, reportColumnLabels as labels, reportColumns as columns, reportEnumLabels, reportTitle, reportTypes } from '../presentation/reports';
import { generateReportExcel, type ReportExportContext } from '../export/reportExcel';
import { generateReportPdf } from '../export/reportPdf';
import './ReportsPage.css';
import { CustomSelect } from '../components/forms/CustomSelect';

type Draft = { from: string; to: string; employeeId: string; scheduleId: string; zoneId: string; laborStatus: string; dayStatus: string; classification: string; interventionAction: string; view: 'EFFECTIVE' | 'ORIGINAL' };
const reportIcons: Record<ReportType, string> = { ATTENDANCE: attendanceIcon, PUNCTUALITY: punctualityIcon, TEMPORARY_EXITS: departuresIcon, INCIDENTS: incidentsIcon, INTERVENTIONS: interventionsIcon, MEALS: mealsIcon, OVERTIME: overtimeIcon, WEEKLY_SUMMARY: weeklySummaryIcon, OVERTIME_ESTIMATES: overtimeEstimatesIcon };
const initialDraft: Draft = { from: '', to: '', employeeId: '', scheduleId: '', zoneId: '', laborStatus: '', dayStatus: '', classification: '', interventionAction: '', view: 'EFFECTIVE' };
const advancedFields = ['scheduleId', 'zoneId', 'laborStatus', 'dayStatus', 'classification', 'interventionAction', 'view'] as const;

export function ReportsPage() {
  const [type, setType] = useState<ReportType>('ATTENDANCE');
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [applied, setApplied] = useState<Draft | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [formError, setFormError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const employees = useQuery({ queryKey: ['employee-management', 'employees', 'catalog'], queryFn: listEmployees, retry: false });
  const schedules = useQuery({ queryKey: ['employee-management', 'schedules', 'catalog'], queryFn: listSchedules, retry: false });
  const zones = useQuery({ queryKey: ['employee-management', 'zones', 'catalog'], queryFn: listZones, retry: false });
  const reportQuery = useMemo(() => {
    if (!applied) return null;
    const parsed = reportListQuerySchema.safeParse({ from: applied.from, to: applied.to, employeeId: applied.employeeId || undefined, scheduleId: applied.scheduleId || undefined, zoneId: applied.zoneId || undefined, laborStatus: applied.laborStatus || undefined, dayStatus: applied.dayStatus || undefined, classification: applied.classification || undefined, interventionAction: applied.interventionAction || undefined, view: applied.view, page, pageSize: 20 });
    return parsed.success ? parsed.data : null;
  }, [applied, page]);
  const exportFilters = useMemo<ReportFilters | null>(() => {
    if (!reportQuery) return null;
    return Object.fromEntries(Object.entries(reportQuery).filter(([key]) => key !== 'page' && key !== 'pageSize')) as ReportFilters;
  }, [reportQuery]);
  const filterSummary = useMemo(() => {
    if (!applied) return [];
    const employee = employees.data?.find((item) => item.id === applied.employeeId);
    const schedule = schedules.data?.find((item) => item.id === applied.scheduleId);
    const zone = zones.data?.find((item) => item.id === applied.zoneId);
    return [
      applied.employeeId ? `Trabajador: ${employee?.fullName ?? 'seleccionado'}` : null,
      applied.scheduleId ? `Horario: ${schedule?.currentVersion?.name ?? 'seleccionado'}` : null,
      applied.zoneId ? `Zona: ${zone?.currentVersion?.name ?? 'seleccionada'}` : null,
      applied.laborStatus ? `Estado laboral: ${reportEnumLabels[applied.laborStatus] ?? applied.laborStatus}` : null,
      applied.dayStatus ? `Estado de jornada: ${reportEnumLabels[applied.dayStatus] ?? applied.dayStatus}` : null,
      applied.classification ? `Clasificación: ${reportEnumLabels[applied.classification] ?? applied.classification}` : null,
      applied.interventionAction ? `Intervención: ${reportEnumLabels[applied.interventionAction] ?? applied.interventionAction}` : null,
      applied.view === 'ORIGINAL' ? 'Vista: Original' : null,
    ].filter((value): value is string => value !== null);
  }, [applied, employees.data, schedules.data, zones.data]);
  const report = useQuery({ queryKey: reportQuery ? reportsKeys.list(type, reportQuery) : ['admin-reports', 'idle'], queryFn: () => getReport(type, reportQuery!), enabled: reportQuery !== null, retry: false });
  const download = useMutation({
    mutationFn: async (format: 'pdf' | 'xlsx') => {
      if (!exportFilters) throw new Error('Consulta el reporte antes de exportarlo.');
      const data = await getAllReportRows(type, exportFilters, (loaded, total) => setExportStatus(`Recuperando registros: ${loaded} de ${total}`));
      setExportStatus(`Generando ${format === 'pdf' ? 'PDF' : 'Excel'}…`);
      const context: ReportExportContext = { type, rows: data.items, filters: exportFilters, timezone: data.timezone, generatedAt: data.generatedAt, filterSummary };
      return format === 'pdf' ? generateReportPdf(context) : generateReportExcel(context);
    },
    onSettled: () => setExportStatus(null),
  });

  function update(key: keyof Draft, value: string) { setDraft((current) => ({ ...current, [key]: value })); }
  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const parsed = validateReportFilters({ ...draft, employeeId: draft.employeeId || undefined, scheduleId: draft.scheduleId || undefined, zoneId: draft.zoneId || undefined, laborStatus: draft.laborStatus || undefined, dayStatus: draft.dayStatus || undefined, classification: draft.classification || undefined, interventionAction: draft.interventionAction || undefined });
    if (!parsed.success) { setFormError(parsed.error.issues[0]?.message ?? 'Revisa los filtros.'); return; }
    setFormError(null); setPage(1); setApplied(draft);
  }
  function changeType(value: ReportType) { setType(value); setApplied(null); setPage(1); setFormError(null); setExportMenuOpen(false); download.reset(); }
  function clearFilters() { setDraft(initialDraft); setApplied(null); setPage(1); setFormError(null); setAdvancedOpen(false); setExportMenuOpen(false); download.reset(); }
  function startDownload(format: 'pdf' | 'xlsx') {
    if (!exportFilters || !report.data || download.isPending) return;
    setExportMenuOpen(false);
    download.mutate(format);
  }
  const totalPages = report.data ? Math.max(1, Math.ceil(report.data.total / report.data.pageSize)) : 1;
  const catalogError = [employees, schedules, zones].find((query) => query.isError)?.error;
  const applicableAdvanced = (_field: typeof advancedFields[number]) => true;
  const advancedFilterCount = advancedFields.filter((field) => applicableAdvanced(field) && draft[field] && (field !== 'view' || draft.view !== 'EFFECTIVE')).length;

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const closeOnOutside = (event: PointerEvent) => { if (!exportMenuRef.current?.contains(event.target as Node)) setExportMenuOpen(false); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExportMenuOpen(false); };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => { document.removeEventListener('pointerdown', closeOnOutside); document.removeEventListener('keydown', closeOnEscape); };
  }, [exportMenuOpen]);

  return <section className="reports-page">
    <div className="reports-heading"><h1>Reportes de colaboradores</h1></div>
    <form className="reports-filters" onSubmit={applyFilters}>
      <div className="reports-primary-fields">
        <label className="reports-worker-field"><span className="reports-sr-only">Trabajador</span><CustomSelect aria-label="Trabajador" value={draft.employeeId} onChange={value => update('employeeId', value)} options={[{ value: '', label: 'Todos los trabajadores' }, ...(employees.data?.map(employee => ({ value: employee.id, label: `${employee.employeeNumber} · ${employee.fullName}` })) ?? [])]} /></label>
        <label className="reports-date-field"><span><img src={calendarIcon} alt="" />Fecha inicial</span><span className="reports-date-value"><span aria-hidden="true">{draft.from ? draft.from.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input type="date" aria-label="Fecha inicial" value={draft.from} max={draft.to || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => update('from', event.target.value)} required /></span></label>
        <img className="reports-range" src={rangeSeparator} alt="" />
        <label className="reports-date-field"><span><img src={calendarIcon} alt="" />Fecha final</span><span className="reports-date-value"><span aria-hidden="true">{draft.to ? draft.to.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input type="date" aria-label="Fecha final" value={draft.to} min={draft.from || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => update('to', event.target.value)} required /></span></label>
      </div>
      {advancedOpen ? <div className="reports-advanced-fields">
        <label>Horario laboral<CustomSelect value={draft.scheduleId} onChange={value => update('scheduleId', value)} options={[{ value: '', label: 'Todos' }, ...(schedules.data?.map(schedule => ({ value: schedule.id, label: schedule.currentVersion?.name ?? schedule.id })) ?? [])]} /></label>
        <label>Zona autorizada<CustomSelect value={draft.zoneId} onChange={value => update('zoneId', value)} options={[{ value: '', label: 'Todas' }, ...(zones.data?.map(zone => ({ value: zone.id, label: zone.currentVersion?.name ?? zone.id })) ?? [])]} /></label>
        <label>Estado laboral<CustomSelect value={draft.laborStatus} onChange={value => update('laborStatus', value)} options={[{ value: '', label: 'Todos' }, { value: 'ACTIVE', label: 'Activo' }, { value: 'SUSPENDED', label: 'Suspendido' }, { value: 'INACTIVE', label: 'Inactivo' }]} /></label>
        <label>Estado de jornada<CustomSelect value={draft.dayStatus} onChange={value => update('dayStatus', value)} options={[{ value: '', label: 'Todos' }, { value: 'OPEN', label: 'Abierta' }, { value: 'COMPLETED', label: 'Completada' }, { value: 'INCOMPLETE', label: 'Incompleta' }]} /></label>
        {applicableAdvanced('classification') ? <label>Clasificación<CustomSelect value={draft.classification} onChange={value => update('classification', value)} options={[{ value: '', label: 'Todas' }, { value: 'ON_TIME', label: 'A tiempo' }, { value: 'LATE', label: 'Retardo' }, { value: 'EARLY', label: 'Salida anticipada' }, { value: 'AFTER_SCHEDULE', label: 'Después del horario' }]} /></label> : null}
        {applicableAdvanced('interventionAction') ? <label>Intervención<CustomSelect value={draft.interventionAction} onChange={value => update('interventionAction', value)} options={[{ value: '', label: 'Todas' }, { value: 'JUSTIFY', label: 'Justificar' }, { value: 'COMPLETE', label: 'Completar' }, { value: 'CORRECT', label: 'Corregir' }, { value: 'INVALIDATE', label: 'Invalidar' }]} /></label> : null}
        <label>Vista<CustomSelect value={draft.view} onChange={value => update('view', value)} options={[{ value: 'EFFECTIVE', label: 'Efectiva' }, { value: 'ORIGINAL', label: 'Original' }]} /></label>
      </div> : null}
      <div className="reports-filter-actions"><button className="reports-more-button" type="button" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((current) => !current)}><img src={filterIcon} alt="" />Filtros avanzados{advancedFilterCount ? <b aria-label={`${advancedFilterCount} filtros avanzados activos`}>{advancedFilterCount}</b> : null}<span className={advancedOpen ? 'reports-chevron is-open' : 'reports-chevron'} aria-hidden="true" /></button><button className="reports-clear-button" type="button" onClick={clearFilters}><img src={cleanIcon} alt="" />Limpiar filtros</button><button className="admin-primary-button" type="submit"><img src={searchIcon} alt="" />Consultar</button></div>
    </form>
    <div className="reports-type-cards" role="tablist" aria-label="Tipo de reporte">{reportTypes.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={type === value} className={type === value ? 'reports-type-card is-selected' : 'reports-type-card'} onClick={() => changeType(value)}><img src={reportIcons[value]} alt="" />{label}</button>)}</div>
    {formError ? <p className="reports-message reports-error" role="alert">{formError}</p> : null}
    {catalogError ? <p className="reports-message reports-error" role="alert">No fue posible cargar uno o más catálogos de filtros. Puedes consultar sin ese filtro.</p> : null}
    {exportStatus ? <p className="reports-message" role="status">{exportStatus}</p> : null}
    {download.isError ? <p className="reports-message reports-error" role="alert">{download.error instanceof ApiClientError ? download.error.message : download.error instanceof Error ? download.error.message : 'No fue posible descargar el reporte.'}</p> : null}
    {download.isSuccess ? <p className="reports-message reports-success" role="status">Descarga iniciada: {download.data}</p> : null}
    <div className="reports-results">
      <div className="reports-results-heading"><h2>{reportTitle(type)}{report.data ? <small> · {report.data.total} resultados</small> : null}</h2><div className="reports-export" ref={exportMenuRef}><button className="reports-export-trigger" type="button" aria-haspopup="menu" aria-expanded={exportMenuOpen} disabled={!report.data || download.isPending} onClick={() => setExportMenuOpen((current) => !current)}><img src={downloadIcon} alt="" />{download.isPending ? 'Preparando…' : 'Extraer datos'}<span className={exportMenuOpen ? 'reports-chevron is-open' : 'reports-chevron'} aria-hidden="true" /></button>{exportMenuOpen ? <div className="reports-export-menu" role="menu"><button type="button" role="menuitem" disabled={download.isPending} onClick={() => startDownload('pdf')}><img src={pdfIcon} alt="" />Descargar PDF</button><button type="button" role="menuitem" disabled={download.isPending} onClick={() => startDownload('xlsx')}><img src={excelIcon} alt="" />Descargar Excel</button></div> : null}</div></div>
      {report.isLoading ? <p className="reports-message" role="status">Cargando reporte…</p> : null}
      {report.isError ? <p className="reports-message reports-error" role="alert">{report.error instanceof ApiClientError ? report.error.message : 'No fue posible consultar el reporte.'}</p> : null}
      {!applied ? <div className="reports-empty-state"><img src={searchIcon} alt="" /><h3>Consulta tu primer reporte</h3><p>Selecciona un periodo y pulsa Consultar para visualizar los resultados</p></div> : null}
      {report.data && report.data.items.length === 0 ? <p className="reports-message">No se encontraron registros para los filtros seleccionados.</p> : null}
      {report.data && report.data.items.length > 0 ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr>{columns[type].map((column) => <th key={column}>{labels[column] ?? column}</th>)}</tr></thead><tbody>{report.data.items.map((row) => <tr key={row.rowId}>{columns[type].map((column) => <td key={column}>{displayReportValue(column, row[column as keyof ReportRow], report.data?.timezone, row)}</td>)}</tr>)}</tbody></table></div> : null}
      {report.data && report.data.total > report.data.pageSize ? <div className="reports-pagination"><button className="reports-page-button" type="button" disabled={page <= 1 || report.isFetching} onClick={() => setPage((current) => current - 1)} aria-label="Página anterior">←</button><span>Página {report.data.page} de {totalPages}</span><button className="reports-page-button" type="button" disabled={page >= totalPages || report.isFetching} onClick={() => setPage((current) => current + 1)} aria-label="Página siguiente">→</button></div> : null}
    </div>
  </section>;
}
