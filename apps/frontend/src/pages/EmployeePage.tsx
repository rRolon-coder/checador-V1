import { useMutation } from '@tanstack/react-query';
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
  // No own-attendance endpoint exists yet. Refreshing auth/me would not refresh attendance.
  return <button className="employee-refresh" type="button" disabled aria-describedby={descriptionId}>
    <img src={refreshIcon} alt="" />Actualizar
  </button>;
}

export function EmployeeStatusPage() {
  return <section className="employee-status" aria-labelledby="employee-status-title">
    <div className="employee-current">
      <h1 id="employee-status-title">Tu estado actual es</h1>
      <div className="employee-unknown">
        <span className="employee-unknown-mark" aria-hidden="true">—</span>
        <p>Estado no disponible</p>
      </div>
      <AttendanceRefresh descriptionId="employee-state-availability" />
      <p className="employee-last-update">Última actualización: —</p>
      <p id="employee-state-availability" className="employee-availability" role="status">
        La consulta de tu jornada estará disponible próximamente. Tu sesión activa no indica tu estado laboral ni el de tu jornada.
      </p>
    </div>
    <section className="employee-day" aria-labelledby="employee-day-title">
      <h2 id="employee-day-title">Historial del día</h2>
      <p className="employee-availability">Los movimientos del día estarán disponibles cuando se habilite la consulta de asistencia.</p>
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
