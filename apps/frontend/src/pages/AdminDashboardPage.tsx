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
import './AdminDashboardPage.css';
import '../components/admin/DashboardButtons.css';

// Labor status and operational state are independent filters.
const filters = [
  { label: 'Activos', icon: activeIcon, selectedIcon: activeSelectedIcon },
  { label: 'En jornada', icon: workingIcon },
  { label: 'Salida temporal', icon: permissionIcon },
  { label: 'Fuera de jornada', icon: outsideIcon },
];

export function AdminDashboardPage() {
  const [selected, setSelected] = useState<string | null>('Activos');
  const [requestedPage, setPage] = useState(1);
  const attendance = useQuery({ queryKey: userAttendanceQueryKey, queryFn: getUserAttendance, staleTime: 30_000, refetchInterval: 60_000, retry: false });
  const date = attendance.data?.localDate;
  const statistics = useQuery({ queryKey: ['admin-dashboard', 'statistics', date, attendance.dataUpdatedAt], queryFn: () => getDashboardStatistics(date!), enabled: Boolean(date) && attendance.isSuccess, retry: false });
  const items = attendance.isSuccess ? attendance.data.items : [];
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
  const refresh = async () => {
    await attendance.refetch();
  };
  const percentage = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;
  const dashboardDays = statistics.data?.days;
  const distribution = dashboardDays ? { completed: dashboardDays.completed, incomplete: dashboardDays.incomplete, withoutRecord: dashboardDays.withoutRecord } : undefined;
  const distributionTotal = distribution ? distribution.completed + distribution.incomplete + distribution.withoutRecord : 0;
  const donut = distributionTotal ? `conic-gradient(#2e4ba9 0 ${distribution!.completed / distributionTotal * 100}%, #d98a55 ${distribution!.completed / distributionTotal * 100}% ${(distribution!.completed + distribution!.incomplete) / distributionTotal * 100}%, #9aa8b8 ${(distribution!.completed + distribution!.incomplete) / distributionTotal * 100}% 100%)` : undefined;
  const series = statistics.data?.series ?? [];
  const seriesMax = Math.max(1, ...series.map(point => Math.max(point.expectedWorkdays, point.withRecord, point.completed)));
  return (
    <>
      <div className="admin-dashboard-heading">
        <h1>Estado actual de personal</h1>
        <div className="admin-dashboard-refresh">
          <button type="button" className="dashboard-button dashboard-button--primary" disabled={busy} onClick={() => void refresh()} aria-describedby="dashboard-availability">
            <img src={refreshIcon} alt="" />Actualizar
          </button>
          <p>Última actualización: {attendance.isSuccess ? time(attendance.data.generatedAt) : 'no disponible'}</p>
        </div>
      </div>
      <div className="admin-dashboard-grid">
        <div className="admin-dashboard-personnel">
          <div className="admin-dashboard-filters" role="group" aria-label="Filtrar estado del personal" aria-describedby="dashboard-availability">
            {filters.map((filter) => <StatusFilterCard key={filter.label} {...filter}
              count={attendance.isSuccess ? filter.label === 'Salida temporal' && temporaryExitCount !== undefined ? temporaryExitCount : items.filter(item => matches(item, filter.label)).length : undefined}
              selected={selected === filter.label}
              onSelect={() => { setSelected(selected === filter.label ? null : filter.label); setPage(1); }} />)}
          </div>
          <DashboardPanel title="Lista de colaboradores" pagination={attendance.isSuccess ? { page, pages, onChange: setPage } : undefined}>
            <div id="dashboard-availability" aria-live="polite">
              {attendance.isPending ? <p className="admin-panel-empty">Cargando colaboradores…</p> : attendance.isError ? <p className="admin-panel-empty" role="alert">No fue posible consultar los colaboradores. Intenta actualizar.</p> : filtered.length === 0 ? <p className="admin-panel-empty">No se encontraron colaboradores{selected ? ' para este filtro' : ''}.</p> : null}
            </div>
            <div className="admin-collaborators">
              {visible.map(item => {
                const state = operationalStatePresentation[item.operationalState];
                const movements = details.isSuccess && details.data[item.employeeId]?.effective?.disposition !== 'INVALIDATED' ? (details.data[item.employeeId]?.effective?.movements ?? []).filter(movement => movement.includedInEffective) : [];
                const ordered = [...movements].sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
                return <article className="admin-collaborator" key={item.employeeId}>
                  <div className="admin-collaborator-summary"><div><h3>{item.employeeName}</h3><p>Número: {item.employeeNumber}</p></div>
                    <div><span className="admin-collaborator-state" style={{ color: state.color }}><img src={state.icon} alt="" />{state.label}</span><p>Último movimiento: {time(ordered.at(-1)?.effectiveAt)}</p></div></div>
                  <div className="admin-collaborator-movements">{ordered.length ? ordered.map(movement => <span key={movement.id} title={`${movementPresentation[movement.type].label} · ${movement.origin === 'ADMINISTRATIVE' ? 'Administrativo' : 'Ordinario'}`}>
                    <img src={movementPresentation[movement.type].icon} alt={movementPresentation[movement.type].label} />{time(movement.effectiveAt)}{movement.origin === 'ADMINISTRATIVE' ? ' · Adm.' : ''}</span>) : <span>{details.isFetching ? 'Cargando movimientos…' : details.isError ? 'Movimientos no disponibles' : 'Sin movimientos efectivos'}</span>}</div>
                </article>;
              })}
            </div>
          </DashboardPanel>
        </div>
        <aside className="admin-dashboard-activity" aria-label="Resumen de movimientos">
          <div className="admin-dashboard-totals">
            <div><span><img src={entriesIcon} alt="" />Entradas registradas hoy</span><span aria-label={statistics.isSuccess && attendance.isSuccess ? 'Total de entradas ordinarias' : 'Cantidad no disponible'}>{statistics.isSuccess && attendance.isSuccess ? statistics.data.entries.ratioOnTime.denominator : '—'}</span></div>
            <div><span><img src={departuresIcon} alt="" />Salidas definitivas hoy</span><span aria-label={statistics.isSuccess && attendance.isSuccess ? 'Total de salidas definitivas ordinarias' : 'Cantidad no disponible'}>{statistics.isSuccess && attendance.isSuccess ? statistics.data.exits.ratioOnTime.denominator : '—'}</span></div>
          </div>
          {statistics.isError ? <p role="alert">No fue posible consultar los totales. Intenta actualizar.</p> : null}
          <DashboardPanel title="Actividad reciente" variant="activity">
            <div className="admin-panel-empty"><p>Los movimientos recientes estarán disponibles próximamente.</p></div>
          </DashboardPanel>
          <section className="admin-dashboard-additional" aria-labelledby="dashboard-additional-title">
            <h2 id="dashboard-additional-title">Resumen de asistencia</h2>
            {statistics.isPending ? <p className="admin-panel-empty">Cargando resumen…</p> : statistics.isError ? <p className="admin-panel-empty" role="alert">No fue posible consultar el resumen. Intenta actualizar.</p> : !distributionTotal && !series.length ? <p className="admin-panel-empty">No hay registros de asistencia para mostrar.</p> : <>
              <div className="admin-dashboard-visual-grid">
                <div className="admin-dashboard-chart-card"><h3>Distribución de jornadas</h3>{distributionTotal ? <div className="admin-dashboard-donut-wrap"><div className="admin-dashboard-donut" style={{ background: donut }} role="img" aria-label={`Jornadas completas ${distribution!.completed}, incompletas ${distribution!.incomplete}, sin registro ${distribution!.withoutRecord}`}><strong>{distributionTotal}</strong><small>jornadas</small></div><ul className="admin-dashboard-legend"><li><i className="legend-complete" />Completas <strong>{distribution!.completed}</strong></li><li><i className="legend-incomplete" />Incompletas <strong>{distribution!.incomplete}</strong></li><li><i className="legend-without-record" />Sin registro <strong>{distribution!.withoutRecord}</strong></li></ul></div> : <p className="admin-panel-empty">Sin jornadas para distribuir.</p>}</div>
                <div className="admin-dashboard-chart-card"><h3>Puntualidad de entradas</h3>{statistics.data ? <><div className="admin-dashboard-segmented" role="img" aria-label={`Entradas puntuales ${statistics.data.entries.onTime}, tardías ${statistics.data.entries.late}`}><span className="segment-on-time" style={{ width: `${statistics.data.entries.onTime + statistics.data.entries.late ? statistics.data.entries.onTime / (statistics.data.entries.onTime + statistics.data.entries.late) * 100 : 0}%` }} /><span className="segment-late" style={{ width: `${statistics.data.entries.onTime + statistics.data.entries.late ? statistics.data.entries.late / (statistics.data.entries.onTime + statistics.data.entries.late) * 100 : 0}%` }} /></div><div className="admin-dashboard-inline-legend"><span><i className="legend-on-time" />Puntuales <strong>{statistics.data.entries.onTime}</strong></span><span><i className="legend-late" />Tardías <strong>{statistics.data.entries.late}</strong></span></div><p className="admin-dashboard-chart-note">Proporción puntual: {percentage(statistics.data.entries.ratioOnTime.percentage)}</p></> : <p className="admin-panel-empty">Sin datos de puntualidad.</p>}</div>
              </div>
              <div className="admin-dashboard-chart-card admin-dashboard-series-card"><h3>Serie diaria</h3>{series.length ? <><div className="admin-dashboard-column-chart" role="img" aria-label="Serie diaria de jornadas esperadas, con registro y completas">{series.map(point => <div className="admin-dashboard-column-group" key={point.localDate}><div className="admin-dashboard-columns"><span className="column-expected" style={{ height: `${point.expectedWorkdays / seriesMax * 100}%` }} /><span className="column-record" style={{ height: `${point.withRecord / seriesMax * 100}%` }} /><span className="column-complete" style={{ height: `${point.completed / seriesMax * 100}%` }} /></div><time dateTime={point.localDate}>{point.localDate.slice(5)}</time></div>)}</div><div className="admin-dashboard-inline-legend"><span><i className="legend-expected" />Esperadas</span><span><i className="legend-record" />Con registro</span><span><i className="legend-complete" />Completas</span></div></> : <p className="admin-panel-empty">Sin serie diaria para el periodo consultado.</p>}</div>
              <div className="admin-dashboard-small-cards"><div><span>Incidencias</span><strong>{operational?.incidents ?? '—'}</strong></div><div><span>Intervenciones administrativas</span><strong>{statistics.data?.interventions.total ?? '—'}</strong></div></div>
            </>}
            <details className="admin-dashboard-more"><summary>Ver más indicadores</summary><div className="admin-dashboard-metric-group"><h3>Estados laborales</h3><div className="admin-dashboard-metrics"><div><span>Suspendidos</span><strong>{operational?.workersByLaborStatus.SUSPENDED ?? '—'}</strong></div><div><span>Inactivos</span><strong>{operational?.workersByLaborStatus.INACTIVE ?? '—'}</strong></div></div></div><div className="admin-dashboard-metric-group"><h3>Jornadas y movimientos</h3><div className="admin-dashboard-metrics"><div><span>Esperadas</span><strong>{statistics.data?.days.expected ?? '—'}</strong></div><div><span>Con registro</span><strong>{statistics.data?.days.withRecord ?? '—'}</strong></div><div><span>Sin registro</span><strong>{statistics.data?.days.withoutRecord ?? '—'}</strong></div><div><span>Completas</span><strong>{statistics.data?.days.completed ?? '—'}</strong></div><div><span>Incompletas</span><strong>{statistics.data?.days.incomplete ?? '—'}</strong></div><div><span>Justificadas</span><strong>{statistics.data?.days.justified ?? '—'}</strong></div><div><span>Cierres automáticos</span><strong>{operational?.autoClosedDays ?? '—'}</strong></div><div><span>Salidas temporales</span><strong>{statistics.data?.temporaryExits.total ?? '—'}</strong></div><div><span>Minutos en salidas temporales</span><strong>{statistics.data?.temporaryExits.knownDurationMinutes ?? '—'}</strong></div></div></div><div className="admin-dashboard-metric-group"><h3>Puntualidad y salidas</h3><div className="admin-dashboard-metrics"><div><span>Entradas puntuales</span><strong>{statistics.data?.entries.onTime ?? '—'}</strong></div><div><span>Entradas tardías</span><strong>{statistics.data?.entries.late ?? '—'}</strong></div><div><span>Salidas anticipadas</span><strong>{statistics.data?.exits.early ?? '—'}</strong></div><div><span>Salidas puntuales</span><strong>{statistics.data?.exits.onTime ?? '—'}</strong></div><div><span>Salidas posteriores</span><strong>{statistics.data?.exits.afterSchedule ?? '—'}</strong></div><div><span>Proporción puntual</span><strong>{statistics.data ? percentage(statistics.data.entries.ratioOnTime.percentage) : '—'}</strong></div></div></div><div className="admin-dashboard-metric-group"><h3>Duraciones e intervenciones</h3><div className="admin-dashboard-metrics"><div><span>Jornadas con duración conocida</span><strong>{statistics.data?.dayDurations.knownCount ?? '—'}</strong></div><div><span>Minutos trabajados conocidos</span><strong>{statistics.data?.dayDurations.knownMinutes ?? '—'}</strong></div><div><span>Minutos sin salidas temporales</span><strong>{statistics.data?.dayDurations.knownWithoutTemporaryMinutes ?? '—'}</strong></div><div><span>Justificaciones administrativas</span><strong>{statistics.data?.interventions.JUSTIFY ?? '—'}</strong></div><div><span>Completados administrativos</span><strong>{statistics.data?.interventions.COMPLETE ?? '—'}</strong></div><div><span>Correcciones administrativas</span><strong>{statistics.data?.interventions.CORRECT ?? '—'}</strong></div><div><span>Invalidaciones administrativas</span><strong>{statistics.data?.interventions.INVALIDATE ?? '—'}</strong></div></div></div>
            </details>
          </section>
        </aside>
      </div>
    </>
  );
}
