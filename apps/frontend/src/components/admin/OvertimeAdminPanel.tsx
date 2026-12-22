import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiClientError } from '../../api/client';
import { getOvertimeBalances, getOvertimeEstimates, getOvertimePeriods, type OvertimeAdminQuery } from '../../api/overtimeAdmin';
import { listEmployees } from '../../api/employees';
import cleanIcon from '../../assets/icons/streamline-sharp_clean-broom-wipe-solid.svg';
import refreshIcon from '../../assets/icons/refresh.svg';
import calendarIcon from '../../assets/icons/calendar-days.svg';
import rangeSeparator from '../../assets/icons/date-range-separator.svg';
import chevronIcon from '../../assets/icons/chevron-down.svg';
import { CustomSelect } from '../forms/CustomSelect';
import './OvertimeAdminPanel.css';

export type OvertimeView = 'balances' | 'periods' | 'estimates';
type PeriodStatus = OvertimeAdminQuery['status'];
const pageSize = 10;

function errorMessage(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'No fue posible cargar la información de horas extra.';
}

function dateTime(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function minutes(value: number | null) {
  if (value === null) return '—';
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (hours && rest === 0) return `${hours} h`;
  return hours ? `${hours} h ${rest.toString().padStart(2, '0')} min` : `${rest} min`;
}

function localDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

export function OvertimeAdminPanel({ view, header }: { view: OvertimeView; header: ReactNode }) {
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<PeriodStatus>();
  const [page, setPage] = useState(1);
  const employees = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees });
  const input: OvertimeAdminQuery = {
    page,
    pageSize,
    ...(employeeId ? { employeeId } : {}),
    ...(view !== 'balances' && from ? { from } : {}),
    ...(view !== 'balances' && to ? { to } : {}),
    ...(view !== 'balances' && status ? { status } : {}),
  };
  const invalidDates = Boolean(from && to && from > to);
  const balances = useQuery({ queryKey: ['admin-overtime', 'balances', input], queryFn: () => getOvertimeBalances(input), enabled: view === 'balances' && !invalidDates, retry: false });
  const periods = useQuery({ queryKey: ['admin-overtime', 'periods', input], queryFn: () => getOvertimePeriods(input), enabled: view === 'periods' && !invalidDates, retry: false });
  const estimates = useQuery({ queryKey: ['admin-overtime', 'estimates', input], queryFn: () => getOvertimeEstimates(input), enabled: view === 'estimates' && !invalidDates, retry: false });
  const current = view === 'balances' ? balances : view === 'periods' ? periods : estimates;
  const items = current.data?.items ?? [];
  const totalPages = current.data ? Math.max(1, Math.ceil(current.data.total / current.data.pageSize)) : 1;

  const clearFilters = () => { setEmployeeId(''); setFrom(''); setTo(''); setStatus(undefined); setPage(1); };
  const workerOptions = [{ value: '', label: 'Todos los trabajadores' }, ...(employees.data?.map((employee) => ({ value: employee.id, label: `${employee.fullName} · ${employee.employeeNumber}` })) ?? [])];
  const statusOptions = [{ value: '', label: 'Todos los estados' }, { value: 'ACTIVE', label: 'Activo' }, { value: 'COMPLETED', label: 'Completado' }, { value: 'AUTO_CLOSED', label: 'Cierre automático' }, { value: 'INCOMPLETE', label: 'Incompleto' }];
  const restrictionLabel = (restriction: string | null) => restriction === 'OVERTIME_NOT_CONFIGURED' ? 'Horas extra sin configurar' : restriction ?? 'No disponible';

  return <section className="admin-overtime" aria-labelledby="attendance-history-title">
    <div className={`admin-overtime-filters${view === 'balances' ? ' is-balances' : ''}`} role="group" aria-label="Filtros de horas extra">
      <div className="admin-overtime-worker-filter"><CustomSelect aria-label="Trabajador" className="admin-overtime-worker-select" disabled={!employees.isSuccess} value={employeeId} onChange={(value) => { setEmployeeId(value); setPage(1); }} options={workerOptions} /></div>
      {view !== 'balances' ? <>
        <div className="admin-overtime-dates">
          <label className="admin-overtime-date"><span><img src={calendarIcon} alt="" />Fecha inicial</span><span className="admin-overtime-date-value"><span aria-hidden="true">{from ? from.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input aria-label="Fecha inicial" type="date" value={from} max={to || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></span></label>
          <img className="admin-overtime-range" src={rangeSeparator} alt="" />
          <label className="admin-overtime-date"><span><img src={calendarIcon} alt="" />Fecha final</span><span className="admin-overtime-date-value"><span aria-hidden="true">{to ? to.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input aria-label="Fecha final" type="date" value={to} min={from || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></span></label>
        </div>
        <div className="admin-overtime-status-filter"><CustomSelect aria-label="Estado" value={status ?? ''} onChange={(value) => { setStatus((value || undefined) as PeriodStatus); setPage(1); }} options={statusOptions} /></div>
      </> : null}
      <div className="admin-overtime-filter-actions">
        <button type="button" className="admin-overtime-refresh" onClick={() => void current.refetch()} disabled={current.isFetching || invalidDates}><img src={refreshIcon} alt="" />Actualizar</button>
        <button type="button" className="admin-overtime-clear" onClick={clearFilters}><img src={cleanIcon} alt="" />Limpiar filtros</button>
      </div>
    </div>
    <div className="admin-overtime-history-shell">
    {header}
    <div className="admin-overtime-content">
    {invalidDates ? <p className="admin-overtime-status" role="alert">La fecha inicial no puede ser posterior a la final.</p> : current.isPending || employees.isPending ? <p className="admin-overtime-status" role="status">Cargando información…</p> : current.isError ? <p className="admin-overtime-status" role="alert">{errorMessage(current.error)}</p> : items.length === 0 ? <p className="admin-overtime-status" role="status">No se encontraron registros.</p> : <div className="admin-overtime-table-wrap" role="region" aria-label={`Tabla de ${view}`} tabIndex={0}>
      {view === 'balances' ? <table><thead><tr><th>Trabajador</th><th>Semana</th><th>Límite diario</th><th>Límite semanal</th><th>Acumuladas</th><th>Disponibles</th><th>Estado</th></tr></thead><tbody>{balances.data?.items.map((item) => <tr key={`${item.employeeId}-${item.weekStart}`}><td>{employees.data?.find((employee) => employee.id === item.employeeId)?.fullName ?? item.employeeId}</td><td>{localDate(item.weekStart)} – {localDate(item.weekEnd)}</td><td>{minutes(item.dailyLimitMinutes)}</td><td>{item.weeklyLimitMinutes === null ? 'Sin límite' : minutes(item.weeklyLimitMinutes)}</td><td>{minutes(item.weeklyConsumedMinutes)}</td><td>{minutes(item.weeklyRemainingMinutes)}</td><td>{item.authorized ? item.canStart ? 'Disponible' : restrictionLabel(item.restriction) : 'No autorizado'}</td></tr>)}</tbody></table> : null}
      {view === 'periods' ? <table><thead><tr><th>Trabajador</th><th>Fecha</th><th>Inicio</th><th>Fin</th><th>Duración reconocida</th><th>Estado</th><th>Cierre</th></tr></thead><tbody>{periods.data?.items.map((item) => <tr key={item.id}><td>{employees.data?.find((employee) => employee.id === item.employeeId)?.fullName ?? item.employeeId}</td><td>{localDate(item.workDate)}</td><td>{dateTime(item.startedAt)}</td><td>{dateTime(item.endedAt)}</td><td>{minutes(item.recognizedMinutes)}</td><td>{item.status === 'ACTIVE' ? 'Activo' : item.status === 'COMPLETED' ? 'Completado' : item.status === 'AUTO_CLOSED' ? 'Cierre automático' : 'Incompleto'}</td><td>{item.status === 'AUTO_CLOSED' ? 'Automático' : item.endedAt ? 'Trabajador' : '—'}</td></tr>)}</tbody></table> : null}
      {view === 'estimates' ? <table><thead><tr><th>Trabajador</th><th>Fecha</th><th>Minutos reconocidos</th><th>Tarifa (MXN/h)</th><th>Importe estimado (MXN)</th><th>Estado</th></tr></thead><tbody>{estimates.data?.items.map((item) => <tr key={item.id}><td>{employees.data?.find((employee) => employee.id === item.employeeId)?.fullName ?? item.employeeId}</td><td>{localDate(item.workDate)}</td><td>{minutes(item.recognizedMinutes)}</td><td>{item.hourlyRate ?? 'Sin tarifa'}</td><td>{item.amount ?? 'Sin tarifa'}</td><td>{item.status === 'ACTIVE' ? 'Activo' : item.status === 'COMPLETED' ? 'Completado' : item.status === 'AUTO_CLOSED' ? 'Cierre automático' : 'Incompleto'}</td></tr>)}</tbody></table> : null}
    </div>}
    {current.isSuccess && current.data.total > current.data.pageSize ? <nav className="admin-overtime-pagination" aria-label="Paginación de horas extra"><button type="button" disabled={page <= 1 || current.isFetching} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page} de {totalPages}</span><button type="button" disabled={page >= totalPages || current.isFetching} onClick={() => setPage((value) => value + 1)}>Siguiente</button></nav> : null}
    </div>
    </div>
  </section>;
}
