import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { attendanceHistoryQuerySchema } from '@checador/contracts';
import { useAuth } from '../auth/AuthContext';
import { getOwnAttendanceState } from '../api/employeeAttendance';
import { getAttendanceHistory } from '../api/attendanceHistory';
import { ApiClientError } from '../api/client';
import { movementPresentation } from '../presentation/attendance';
import { MealSummary } from '../components/attendance/MealSummary';
import refreshIcon from '../assets/icons/refresh.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import './EmployeeHistoryPage.css';
import { CustomSelect } from '../components/forms/CustomSelect';

export function EmployeeHistoryPage() {
  const { session } = useAuth();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const range = { ...(startDate ? { from: startDate } : {}), ...(endDate ? { to: endDate } : {}) };
  const valid = attendanceHistoryQuerySchema.safeParse({ ...range, page, pageSize: 10 }).success;
  const own = useQuery({ queryKey: ['employee-attendance', session?.user.id],
    queryFn: () => getOwnAttendanceState(session!.user), enabled: Boolean(session), staleTime: 0, gcTime: 0, retry: false });
  const history = useQuery({ queryKey: ['employee-history', session?.user.id, own.data?.employeeId, own.dataUpdatedAt, range, page],
    queryFn: () => getAttendanceHistory({ ...range, employeeId: own.data!.employeeId, page, pageSize: 10 }),
    enabled: own.isSuccess && !own.isFetching && valid, refetchOnWindowFocus: false, retry: false });
  const busy = own.isFetching || history.isFetching;
  const failed = own.isError || history.isError;
  const ready = own.isSuccess && history.isSuccess && valid && !failed;
  const error = own.error ?? history.error;
  const dateLabel = (value: string) => value ? value.split('-').reverse().join('/') : 'dd/mm/aa';
  const time = (instant: string) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(instant)) + ' UTC';
  return <section className="employee-history employee-history-connected" aria-labelledby="employee-history-title" aria-busy={busy}>
    <div className="employee-history-heading">
      <h1 id="employee-history-title">Historial de asistencia</h1>
      <button className="employee-refresh" type="button" disabled={busy || !valid} onClick={() => void own.refetch()} aria-describedby="employee-history-availability">
        <img src={refreshIcon} alt="" />{busy ? 'Actualizando…' : 'Actualizar'}
      </button>
    </div>
    <div className="employee-filters" role="group" aria-label="Filtros del historial">
      <div className="employee-history-type"><CustomSelect aria-label="Tipo de movimiento" disabled value="" describedBy="employee-history-type-note" options={[{ value: '', label: 'Tipo de movimiento' }, ...Object.entries(movementPresentation).map(([value, visual]) => ({ value, label: visual.label }))]} /><small id="employee-history-type-note">Próximamente disponible</small></div>
      <div className="employee-dates">
        {[
          { label: 'Fecha inicial', value: startDate, change: setStartDate, min: undefined, max: endDate || undefined },
          { label: 'Fecha final', value: endDate, change: setEndDate, min: startDate || undefined, max: undefined },
        ].map(field => <label className="employee-date" key={field.label}>
          <img src={calendarIcon} alt="" /><span aria-hidden="true">{dateLabel(field.value)}</span>
          <input type="date" aria-label={field.label} value={field.value} min={field.min} max={field.max}
            onChange={event => { field.change(event.target.value); setPage(1); }} />
        </label>)}
      </div>
    </div>
    <p className="employee-history-range">{startDate || endDate ? `Historial del día ${startDate ? dateLabel(startDate) : 'inicio'} al ${endDate ? dateLabel(endDate) : 'más reciente'}` : 'Historial de asistencia'}</p>
    <div className="employee-history-empty">
      <p id="employee-history-availability" className="employee-availability" role={failed || !valid ? 'alert' : 'status'}>
        {!valid ? 'El intervalo de fechas no es válido.' : busy ? 'Cargando historial…' : failed ? error instanceof ApiClientError ? error.message : 'No fue posible consultar el historial. Pulsa Actualizar para reintentar.'
          : ready && history.data.total === 0 ? startDate || endDate ? 'No se encontraron registros para estas fechas.' : 'No se encontraron registros de asistencia.' : ''}
      </p>
      {ready ? <>
        {history.data.items.length ? <p className="employee-history-timezone">Horas en UTC; la zona horaria de la instalación no está disponible para el trabajador.</p> : null}
        {history.data.details.map((detail, index) => {
          const summary = history.data.items[index]!;
          const effective = detail.effective;
          const movements = [...(effective?.movements ?? [])].sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
          return <section className="employee-history-day" key={`${summary.employeeId}-${summary.workDate}`} aria-label={`Movimientos del ${dateLabel(summary.workDate)}`}>
            <h2>{dateLabel(summary.workDate)}</h2>
            {effective?.justification ? <p>Justificación administrativa: {effective.justification}</p> : null}
            <MealSummary meal={effective?.meal} timeZone="UTC" />
            {movements.length ? <ol className="employee-day-movements">{movements.map(movement => {
              const visual = movementPresentation[movement.type];
              return <li key={movement.id}>
                <div className="employee-movement-heading" style={{ color: visual.color }}><span><img src={visual.icon} alt="" />{visual.label}</span><time dateTime={movement.effectiveAt}>{time(movement.effectiveAt)}</time></div>
                {movement.reason ? <p>{movement.reason}</p> : null}
                <p className="employee-movement-origin">{movement.origin === 'ADMINISTRATIVE' ? 'Registro administrativo' : 'Registro ordinario'}{movement.lastInterventionId ? ' · Con intervención' : ''}{!movement.includedInEffective || effective?.disposition === 'INVALIDATED' ? ' · Invalidado' : ''}</p>
                {movement.justification ? <p>Justificación: {movement.justification}</p> : null}
              </li>;
            })}</ol> : <p className="employee-availability">Sin movimientos registrados para esta fecha.</p>}
          </section>;
        })}
        {history.data.total > history.data.pageSize ? <nav className="employee-history-pagination" aria-label="Paginación de jornadas">
          <button type="button" aria-label="Página anterior" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}><span className="employee-history-arrow employee-history-arrow-left" aria-hidden="true" /></button>
          <span>Página {page} de {Math.ceil(history.data.total / history.data.pageSize)}</span>
          <button type="button" aria-label="Página siguiente" disabled={busy || page * history.data.pageSize >= history.data.total} onClick={() => setPage(page + 1)}><span className="employee-history-arrow" aria-hidden="true" /></button>
        </nav> : null}
      </> : null}
    </div>
  </section>;
}
