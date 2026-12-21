import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getUserAttendance, userAttendanceQueryKey } from '../api/userAttendance';
import { getDashboardDetails, getDashboardStatistics } from '../api/adminDashboard';
import { operationalStatePresentation, movementPresentation } from '../presentation/attendance';
import { StatusFilterCard } from '../components/admin/StatusFilterCard';
import { DashboardPanel } from '../components/admin/DashboardPanel';
import activeIcon from '../assets/icons/user-desactivado.svg';
import activeSelectedIcon from '../assets/icons/users-activo.svg';
import workingIcon from '../assets/icons/States/mdi_briefcase-clock-blue.svg';
import permissionIcon from '../assets/icons/States/material-symbols_briefcase-meal-blue.svg';
import outsideIcon from '../assets/icons/States/mdi_briefcase-off-blue.png';
import entriesIcon from '../assets/icons/registered entries.svg';
import departuresIcon from '../assets/icons/departures.svg';
import refreshIcon from '../assets/icons/refresh.svg';
import chevronIcon from '../assets/icons/chevron-right.svg';
import './AdminDashboardPage.css';
import '../components/admin/DashboardButtons.css';

const filters = [
  { label: 'Activos', icon: activeIcon, selectedIcon: activeSelectedIcon },
  { label: 'En jornada', icon: workingIcon },
  { label: 'Salida temporal', icon: permissionIcon },
  { label: 'Fuera de jornada', icon: outsideIcon },
];

type Indicator = [string, number | string | undefined];
type IndicatorPage = { title: string; items: Indicator[] };

export function sortWorkersByName<T extends { employeeName: string; employeeNumber: string; employeeId: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, 'es', { sensitivity: 'base' })
    || a.employeeNumber.localeCompare(b.employeeNumber, 'es', { sensitivity: 'base' })
    || a.employeeId.localeCompare(b.employeeId),
  );
}

export function AdminDashboardPage() {
  const [selected, setSelected] = useState<string | null>('Activos');
  const [requestedPage, setPage] = useState(1);
  const [indicatorPage, setIndicatorPage] = useState(0);
  const attendance = useQuery({ queryKey: userAttendanceQueryKey, queryFn: getUserAttendance, staleTime: 30_000, refetchInterval: 60_000, retry: false });
  const date = attendance.data?.localDate;
  const statistics = useQuery({ queryKey: ['admin-dashboard', 'statistics', date, attendance.dataUpdatedAt], queryFn: () => getDashboardStatistics(date!), enabled: Boolean(date) && attendance.isSuccess, retry: false });
  // getUserAttendance retrieves all calendar pages before returning, so this is
  // a global order and does not reorder an already paginated backend response.
  const items = attendance.isSuccess ? sortWorkersByName(attendance.data.items) : [];
  const operational = attendance.isSuccess ? attendance.data.operational : undefined;
  const matches = (item: typeof items[number], label: string | null) => label === 'Activos' ? item.laborStatus === 'ACTIVE'
    : label === 'En jornada' ? item.operationalState === 'WORKING' : label === 'Salida temporal' ? item.operationalState === 'ON_PERMISSION' || item.operationalState === 'ON_MEAL'
      : label === 'Fuera de jornada' ? item.operationalState === 'OUTSIDE' : true;
  const filtered = items.filter(item => matches(item, selected));
  const temporaryExitCount = operational ? operational.onPermission + (operational.onMeal ?? 0) : undefined;
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const page = Math.min(requestedPage, pages);
  const visible = filtered.slice((page - 1) * 6, page * 6);
  const details = useQuery({ queryKey: ['admin-dashboard', 'details', date, visible.map(item => item.employeeId), attendance.dataUpdatedAt], queryFn: () => getDashboardDetails(visible), enabled: attendance.isSuccess && visible.length > 0, retry: false });
  const time = (instant: string | undefined) => instant && attendance.data ? new Intl.DateTimeFormat('es-MX', { timeZone: attendance.data.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(instant)) : '—';
  const busy = attendance.isFetching || statistics.isFetching || details.isFetching;
  const refresh = async () => { await attendance.refetch(); };
  const percentage = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;
  const dashboardDays = statistics.data?.days;
  const distribution = dashboardDays ? { completed: dashboardDays.completed, incomplete: dashboardDays.incomplete, withoutRecord: dashboardDays.withoutRecord } : undefined;
  const distributionTotal = distribution ? distribution.completed + distribution.incomplete + distribution.withoutRecord : 0;
  const donut = distributionTotal ? `conic-gradient(#2e4ba9 0 ${distribution!.completed / distributionTotal * 100}%, #d98a55 ${distribution!.completed / distributionTotal * 100}% ${(distribution!.completed + distribution!.incomplete) / distributionTotal * 100}%, #9aa8b8 ${(distribution!.completed + distribution!.incomplete) / distributionTotal * 100}% 100%)` : undefined;
  const series = statistics.data?.series ?? [];
  const seriesMax = Math.max(1, ...series.map(point => Math.max(point.expectedWorkdays, point.withRecord, point.completed)));
  const operationalMetrics = operational?.metrics ?? {};
  const statisticsMetrics = statistics.data?.metrics ?? {};
  const toIndicators = (entries: Array<[string, number | string | null | undefined]>): Indicator[] => entries.filter(([, value]) => value !== undefined && value !== null) as Indicator[];
  const overtimeMetrics = toIndicators([
    ['Trabajadores en horas extra', operationalMetrics.worker_OVERTIME_WORKING],
    ['Periodos extra activos', operationalMetrics.overtime_ACTIVE],
    ['Minutos extra registrados', statisticsMetrics.overtimeMinutes],
    ['Minutos extra disponibles', statisticsMetrics.availableMinutes],
  ]);
  const indicatorPages: IndicatorPage[] = [
    { title: 'Estados laborales', items: toIndicators([['Activos', operational?.workersByLaborStatus.ACTIVE], ['Suspendidos', operational?.workersByLaborStatus.SUSPENDED], ['Inactivos', operational?.workersByLaborStatus.INACTIVE], ['En jornada', operational?.working], ['Salida temporal', temporaryExitCount], ['Fuera de jornada', items.filter(item => item.operationalState === 'OUTSIDE').length]]) },
    { title: 'Jornadas y movimientos', items: toIndicators([['Esperadas', statistics.data?.days.expected], ['Con registro', statistics.data?.days.withRecord], ['Sin registro', statistics.data?.days.withoutRecord], ['Completas', statistics.data?.days.completed], ['Incompletas', statistics.data?.days.incomplete], ['Justificadas', statistics.data?.days.justified], ['Cierres automáticos', operational?.autoClosedDays], ['Salidas temporales', statistics.data?.temporaryExits.total], ['Minutos en salidas temporales', statistics.data?.temporaryExits.knownDurationMinutes]]) },
    { title: 'Puntualidad y salidas', items: toIndicators([['Entradas puntuales', statistics.data?.entries.onTime], ['Entradas tardías', statistics.data?.entries.late], ['Salidas anticipadas', statistics.data?.exits.early], ['Salidas puntuales', statistics.data?.exits.onTime], ['Salidas posteriores', statistics.data?.exits.afterSchedule], ['Proporción puntual', statistics.data ? percentage(statistics.data.entries.ratioOnTime.percentage) : undefined]]) },
    ...(overtimeMetrics.length ? [{ title: 'Horas extraordinarias', items: overtimeMetrics }] : []),
  ];
  const activeIndicatorPage = indicatorPages[indicatorPage % indicatorPages.length]!;

  return <>
    <div className="admin-dashboard-heading">
      <h1>Estado actual de personal</h1>
      <div className="admin-dashboard-totals" aria-label="Resumen de movimientos de hoy">
        <div><span className="admin-dashboard-total-label"><img src={entriesIcon} alt="" /><span>Entradas registradas hoy</span></span><strong>{statistics.isSuccess && attendance.isSuccess ? statistics.data.entries.ratioOnTime.denominator : '—'}</strong></div>
        <div><span className="admin-dashboard-total-label"><img src={departuresIcon} alt="" /><span>Salidas definitivas hoy</span></span><strong>{statistics.isSuccess && attendance.isSuccess ? statistics.data.exits.ratioOnTime.denominator : '—'}</strong></div>
      </div>
      <div className="admin-dashboard-refresh">
        <button type="button" className="dashboard-button dashboard-button--primary" disabled={busy} onClick={() => void refresh()} aria-describedby="dashboard-availability"><img src={refreshIcon} alt="" />Actualizar</button>
        <p>Última actualización: {attendance.isSuccess ? time(attendance.data.generatedAt) : 'no disponible'}</p>
      </div>
    </div>
    <div className="admin-dashboard-grid">
      <div className="admin-dashboard-personnel">
        <div className="admin-dashboard-filters" role="group" aria-label="Filtrar estado del personal" aria-describedby="dashboard-availability">
          {filters.map(filter => <StatusFilterCard key={filter.label} {...filter} count={attendance.isSuccess ? filter.label === 'Salida temporal' && temporaryExitCount !== undefined ? temporaryExitCount : items.filter(item => matches(item, filter.label)).length : undefined} selected={selected === filter.label} onSelect={() => { setSelected(selected === filter.label ? null : filter.label); setPage(1); }} />)}
        </div>
        <DashboardPanel title="Lista de colaboradores" pagination={attendance.isSuccess ? { page, pages, onChange: setPage } : undefined}>
          <div id="dashboard-availability" aria-live="polite">{attendance.isPending ? <p className="admin-panel-empty">Cargando colaboradores…</p> : attendance.isError ? <p className="admin-panel-empty" role="alert">No fue posible consultar los colaboradores. Intenta actualizar.</p> : filtered.length === 0 ? <p className="admin-panel-empty">No se encontraron colaboradores{selected ? ' para este filtro' : ''}.</p> : null}</div>
          <div className="admin-collaborators">{visible.map(item => {
            const state = operationalStatePresentation[item.operationalState];
            const movements = details.isSuccess && details.data[item.employeeId]?.effective?.disposition !== 'INVALIDATED' ? (details.data[item.employeeId]?.effective?.movements ?? []).filter(movement => movement.includedInEffective) : [];
            const ordered = [...movements].sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
            return <article className="admin-collaborator" key={item.employeeId}><div className="admin-collaborator-summary"><div><h3>{item.employeeName}</h3><p>Número: {item.employeeNumber}</p></div><div><span className="admin-collaborator-state" style={{ color: state.color }}><img src={state.icon} alt="" />{state.label}</span><p>Último movimiento: {time(ordered.at(-1)?.effectiveAt)}</p></div></div><div className="admin-collaborator-movements">{ordered.length ? ordered.map(movement => <span key={movement.id} title={`${movementPresentation[movement.type].label} · ${movement.origin === 'ADMINISTRATIVE' ? 'Administrativo' : 'Ordinario'}`}><img src={movementPresentation[movement.type].icon} alt={movementPresentation[movement.type].label} />{time(movement.effectiveAt)}{movement.origin === 'ADMINISTRATIVE' ? ' · Adm.' : ''}</span>) : <span>{details.isFetching ? 'Cargando movimientos…' : details.isError ? 'Movimientos no disponibles' : 'Sin movimientos efectivos'}</span>}</div></article>;
          })}</div>
        </DashboardPanel>
      </div>
      <aside className="admin-dashboard-activity" aria-label="Indicadores y gráficas">
        <section className="admin-dashboard-additional" aria-labelledby="dashboard-additional-title">
          <div className="admin-dashboard-indicators-heading"><h2 id="dashboard-additional-title">Indicadores laborales</h2><div className="admin-dashboard-indicator-controls"><button type="button" className="dashboard-button dashboard-button--icon" aria-label="Indicadores anteriores" onClick={() => setIndicatorPage((indicatorPage - 1 + indicatorPages.length) % indicatorPages.length)}><img className="admin-chevron-previous" src={chevronIcon} alt="" /></button><span>{(indicatorPage % indicatorPages.length) + 1} de {indicatorPages.length}</span><button type="button" className="dashboard-button dashboard-button--icon" aria-label="Siguientes indicadores" onClick={() => setIndicatorPage((indicatorPage + 1) % indicatorPages.length)}><img src={chevronIcon} alt="" /></button></div></div>
          {statistics.isPending ? <p className="admin-panel-empty">Cargando resumen…</p> : statistics.isError ? <p className="admin-panel-empty" role="alert">No fue posible consultar el resumen. Intenta actualizar.</p> : !distributionTotal && !series.length ? <p className="admin-panel-empty">No hay registros de asistencia para mostrar.</p> : <>
            <section className="admin-dashboard-indicator-page" aria-live="polite" aria-label={activeIndicatorPage.title}><h3>{activeIndicatorPage.title}</h3><div className="admin-dashboard-metrics">{activeIndicatorPage.items.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}</div></section>
            <div className="admin-dashboard-visual-grid">
              <div className="admin-dashboard-chart-card"><h3>Distribución de jornadas</h3>{distributionTotal ? <div className="admin-dashboard-donut-wrap"><div className="admin-dashboard-donut" style={{ background: donut }} role="img" aria-label={`Jornadas completas ${distribution!.completed}, incompletas ${distribution!.incomplete}, sin registro ${distribution!.withoutRecord}`}><strong>{distributionTotal}</strong><small>jornadas</small></div><ul className="admin-dashboard-legend"><li><i className="legend-complete" />Completas <strong>{distribution!.completed}</strong></li><li><i className="legend-incomplete" />Incompletas <strong>{distribution!.incomplete}</strong></li><li><i className="legend-without-record" />Sin registro <strong>{distribution!.withoutRecord}</strong></li></ul></div> : <p className="admin-panel-empty">Sin jornadas para distribuir.</p>}</div>
              <div className="admin-dashboard-chart-card"><h3>Puntualidad de entradas</h3>{statistics.data ? <><div className="admin-dashboard-segmented" role="img" aria-label={`Entradas puntuales ${statistics.data.entries.onTime}, tardías ${statistics.data.entries.late}`}><span className="segment-on-time" style={{ width: `${statistics.data.entries.onTime + statistics.data.entries.late ? statistics.data.entries.onTime / (statistics.data.entries.onTime + statistics.data.entries.late) * 100 : 0}%` }} /><span className="segment-late" style={{ width: `${statistics.data.entries.onTime + statistics.data.entries.late ? statistics.data.entries.late / (statistics.data.entries.onTime + statistics.data.entries.late) * 100 : 0}%` }} /></div><div className="admin-dashboard-inline-legend"><span><i className="legend-on-time" />Puntuales <strong>{statistics.data.entries.onTime}</strong></span><span><i className="legend-late" />Tardías <strong>{statistics.data.entries.late}</strong></span></div><p className="admin-dashboard-chart-note">Proporción puntual: {percentage(statistics.data.entries.ratioOnTime.percentage)}</p></> : <p className="admin-panel-empty">Sin datos de puntualidad.</p>}</div>
            </div>
            <div className="admin-dashboard-chart-card admin-dashboard-series-card"><h3>Serie diaria</h3>{series.length ? <><div className="admin-dashboard-column-chart" role="img" aria-label="Serie diaria de jornadas esperadas, con registro y completas">{series.map(point => <div className="admin-dashboard-column-group" key={point.localDate}><div className="admin-dashboard-columns"><span className="column-expected" style={{ height: `${point.expectedWorkdays / seriesMax * 100}%` }} /><span className="column-record" style={{ height: `${point.withRecord / seriesMax * 100}%` }} /><span className="column-complete" style={{ height: `${point.completed / seriesMax * 100}%` }} /></div><time dateTime={point.localDate}>{point.localDate.slice(5)}</time></div>)}</div><div className="admin-dashboard-inline-legend"><span><i className="legend-expected" />Esperadas</span><span><i className="legend-record" />Con registro</span><span><i className="legend-complete" />Completas</span></div></> : <p className="admin-panel-empty">Sin serie diaria para el periodo consultado.</p>}</div>
            <div className="admin-dashboard-small-cards"><div><span>Incidencias</span><strong>{operational?.incidents ?? '—'}</strong></div><div><span>Intervenciones administrativas</span><strong>{statistics.data?.interventions.total ?? '—'}</strong></div></div>
          </>}
        </section>
      </aside>
    </div>
  </>;
}
