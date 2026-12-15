import { getOwnAttendanceState, getOwnDayHistory } from '../api/employeeAttendance';
import { operationalStatePresentation, movementPresentation } from '../presentation/attendance';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { logout } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import logoutIcon from '../assets/icons/log out.svg';
import menuIcon from '../assets/icons/menu-burger.svg';
import refreshIcon from '../assets/icons/refresh.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import '../components/admin/AdminDashboardLayout.css';
import './EmployeePage.css';

export function EmployeeLayout() {
  const { session, setSession } = useAuth();
  const location = useLocation();
  const signOut = useMutation({
    mutationFn: () => logout(session!.csrfToken),
    onSuccess: () => setSession(null),
  });
  return <div className="admin-dashboard employee-page">
    <header className="employee-header">
      <div className="employee-header-inner">
        <details className="employee-menu">
          <summary aria-label="Menú de cuenta"><img src={menuIcon} alt="" /></summary>
          <Link to="/account/password" state={{ from: location.pathname }}>Cambiar contraseña</Link>
        </details>
        <p>Hola, {session?.user.displayName}</p>
        <button type="button" aria-label="Cerrar sesión" title="Cerrar sesión" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
          <img src={logoutIcon} alt="" />
        </button>
      </div>
    </header>
    <main className="employee-content">
      {signOut.isPending ? <p role="status">Cerrando sesión…</p> : null}
      {signOut.isError ? <p className="employee-error" role="alert">{signOut.error instanceof ApiClientError
        ? signOut.error.message : 'No fue posible cerrar sesión. Intenta nuevamente.'}</p> : null}
      {location.pathname !== '/account/password' ? <nav className="employee-tabs" aria-label="Navegación del trabajador">
        <NavLink to="/employee" end>Estado actual</NavLink>
        <NavLink to="/employee/history">Historial</NavLink>
      </nav> : null}
      <Outlet />
    </main>
  </div>;
}

function AttendanceRefresh({ descriptionId }: { descriptionId: string }) {
  // General history integration is pending; this control remains disabled there.
  return <button className="employee-refresh" type="button" disabled aria-describedby={descriptionId}>
    <img src={refreshIcon} alt="" />Actualizar
  </button>;
}

export function EmployeeStatusPage() {
  const { session } = useAuth();
  const state = useQuery({ queryKey: ['employee-attendance', session?.user.id, session?.user.roles],
    queryFn: () => getOwnAttendanceState(session!.user), enabled: Boolean(session), retry: false });
  const day = useQuery({ queryKey: ['employee-day', session?.user.id, state.data?.employeeId, state.data?.workDate, state.dataUpdatedAt],
    queryFn: () => getOwnDayHistory(state.data!), enabled: state.isSuccess && !state.isFetching, refetchOnWindowFocus: false, retry: false });
  const current = state.isSuccess ? state.data : undefined;
  const visual = current ? operationalStatePresentation[current.operationalState] : undefined;
  const busy = state.isFetching || day.isFetching;
  const history = current && day.isSuccess ? day.data : undefined;
  const effective = history?.effective;
  const movements = [...(effective?.movements ?? [])].sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  // Own-attendance contracts do not expose installation timezone. Explicit UTC
  // avoids silently presenting browser-local time as installation-local time.
  const time = (instant: string | number) => new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(instant)) + ' UTC';
  const stateError = state.error instanceof ApiClientError ? state.error.message : 'No fue posible consultar tu estado. Intenta actualizar.';
  const dayError = day.error instanceof ApiClientError ? day.error.message : 'No fue posible consultar los movimientos. Intenta actualizar.';
  return <section className="employee-status" aria-labelledby="employee-status-title" aria-busy={busy}>
    <div className="employee-current">
      <h1 id="employee-status-title">Tu estado actual es</h1>
      <div className="employee-unknown" style={visual ? { color: visual.color } : undefined}>
        {visual ? <img className="employee-state-icon" src={visual.icon} alt="" /> : <span className="employee-unknown-mark" aria-hidden="true">—</span>}
        <p>{visual?.label ?? (state.isPending ? 'Consultando estado…' : 'Estado no disponible')}</p>
      </div>
      <button className="employee-refresh" type="button" disabled={busy} onClick={() => void state.refetch()} aria-describedby="employee-state-availability">
        <img src={refreshIcon} alt="" />{busy ? 'Actualizando…' : 'Actualizar'}
      </button>
      <p className="employee-last-update">Última actualización: {current ? time(state.dataUpdatedAt) : '—'}</p>
      <p id="employee-state-availability" className="employee-availability" role={state.isError ? 'alert' : 'status'}>
        {state.isError ? stateError : current ? `Fecha laboral: ${current.workDate}. ${current.dayStatus === 'COMPLETED' ? 'Jornada finalizada.' : current.dayStatus === 'INCOMPLETE' ? 'Jornada cerrada incompleta; no implica una salida registrada.' : current.dayStatus === 'OPEN' ? 'Jornada abierta.' : 'Sin jornada ordinaria registrada.'}` : 'Consultando tu jornada…'}
      </p>
    </div>
    <section className="employee-day" aria-labelledby="employee-day-title">
      <h2 id="employee-day-title">Historial del día</h2>
      {!current ? <p className="employee-availability">{state.isError ? 'Historial no disponible.' : 'Consultando tu jornada…'}</p>
        : day.isPending ? <p className="employee-availability" role="status">Cargando movimientos…</p>
        : day.isError ? <p className="employee-error" role="alert">{dayError}</p>
        : <>
          <p className="employee-availability employee-timezone-note">Horas en UTC; la hora local de la instalación aún no está disponible.</p>
          {effective?.justification ? <p className="employee-availability">Justificación administrativa: {effective.justification}</p> : null}
          {movements.length === 0 ? <p className="employee-availability">No hay movimientos registrados para este día.</p> : <ol className="employee-day-movements">
            {movements.map(movement => {
              const presentation = movementPresentation[movement.type];
              const invalid = !movement.includedInEffective || effective?.disposition === 'INVALIDATED';
              return <li key={movement.id}>
                <div className="employee-movement-heading" style={{ color: presentation.color }}><span><img src={presentation.icon} alt="" />{presentation.label}</span><time dateTime={movement.effectiveAt}>{time(movement.effectiveAt)}</time></div>
                {movement.reason ? <p>{movement.reason}</p> : null}
                <p className="employee-movement-origin">{movement.origin === 'ADMINISTRATIVE' ? 'Registro administrativo' : 'Registro ordinario'}{movement.lastInterventionId ? ' · Con intervención' : ''}{invalid ? ' · Invalidado' : ''}</p>
                {movement.justification ? <p>Justificación: {movement.justification}</p> : null}
              </li>;
            })}
          </ol>}
        </>}
    </section>
  </section>;
}

export function EmployeeHistoryPage() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const dateLabel = (value: string) => value ? value.split('-').reverse().join('/') : 'dd/mm/aa';
  return <section className="employee-history" aria-labelledby="employee-history-title">
    <div className="employee-history-heading">
      <h1 id="employee-history-title">Historial de asistencia</h1>
      <AttendanceRefresh descriptionId="employee-history-availability" />
    </div>
    <div className="employee-filters" role="group" aria-label="Filtros del historial" aria-describedby="employee-history-availability">
      <select aria-label="Tipo de movimiento" disabled defaultValue=""><option value="">Tipo de movimiento</option></select>
      <div className="employee-dates">
        {[
          { label: 'Fecha inicial', value: startDate, change: setStartDate, min: undefined, max: endDate || undefined },
          { label: 'Fecha final', value: endDate, change: setEndDate, min: startDate || undefined, max: undefined },
        ].map((field) => <label className="employee-date" key={field.label}>
          <img src={calendarIcon} alt="" /><span aria-hidden="true">{dateLabel(field.value)}</span>
          <input type="date" aria-label={field.label} value={field.value} min={field.min} max={field.max}
            onChange={(event) => field.change(event.target.value)} />
        </label>)}
      </div>
    </div>
    <p className="employee-history-range">Historial del día {dateLabel(startDate)} al {dateLabel(endDate)}</p>
    <div className="employee-history-empty">
      <p id="employee-history-availability" className="employee-availability" role="status">
        Tu historial de asistencia estará disponible próximamente. Aún no es posible consultar movimientos ni aplicar filtros.
      </p>
    </div>
  </section>;
}
