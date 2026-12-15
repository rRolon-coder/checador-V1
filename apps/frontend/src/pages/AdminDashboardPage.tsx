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
  const matches = (item: typeof items[number], label: string | null) => label === 'Activos' ? item.laborStatus === 'ACTIVE'
    : label === 'En jornada' ? item.operationalState === 'WORKING' : label === 'Salida temporal' ? item.operationalState === 'ON_PERMISSION'
      : label === 'Fuera de jornada' ? item.operationalState === 'OUTSIDE' : true;
  const filtered = items.filter(item => matches(item, selected));
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const page = Math.min(requestedPage, pages);
  const visible = filtered.slice((page - 1) * 6, page * 6);
  const details = useQuery({ queryKey: ['admin-dashboard', 'details', date, visible.map(item => item.employeeId), attendance.dataUpdatedAt], queryFn: () => getDashboardDetails(visible), enabled: attendance.isSuccess && visible.length > 0, retry: false });
  const time = (instant: string | undefined) => instant && attendance.data ? new Intl.DateTimeFormat('es-MX', { timeZone: attendance.data.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(instant)) : '—';
  const busy = attendance.isFetching || statistics.isFetching || details.isFetching;
  const refresh = async () => {
    await attendance.refetch();
  };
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
              count={attendance.isSuccess ? items.filter(item => matches(item, filter.label)).length : undefined}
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
        </aside>
      </div>
    </>
  );
}
