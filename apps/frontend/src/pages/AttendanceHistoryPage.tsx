import { movementPresentation } from '../presentation/attendance';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { attendanceMovementTypeSchema, type AttendanceMovementType } from '@checador/contracts';
import { getAttendanceHistory, getAttendanceTimezone } from '../api/attendanceHistory';
import { listEmployees } from '../api/employees';
import cleanIcon from '../assets/icons/streamline-sharp_clean-broom-wipe-solid.svg';
import filterIcon from '../assets/icons/clarity_filter-solid.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import rangeSeparator from '../assets/icons/date-range-separator.svg';
import chevronIcon from '../assets/icons/chevron-down.svg';
import manageAttendanceIcon from '../assets/icons/figma/attendance-manage.svg';
import './AttendanceHistoryPage.css';
import { AttendanceCorrectionModal } from '../components/admin/AttendanceCorrectionModal';
import { MealSummary } from '../components/attendance/MealSummary';
import { CustomSelect } from '../components/forms/CustomSelect';
import { OvertimeAdminPanel, type OvertimeView } from '../components/admin/OvertimeAdminPanel';

export function AttendanceHistoryPage() {
  const [section, setSection] = useState<'history' | 'overtime'>('history');
  const [overtimeView, setOvertimeView] = useState<OvertimeView>('balances');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [employeeId, setEmployeeId] = useState('');
  const [movementType, setMovementType] = useState<AttendanceMovementType | ''>('');
  const [applied, setApplied] = useState<{ employeeId: string; from: string; to: string; movementType: AttendanceMovementType | '' }>({ employeeId: '', from: '', to: '', movementType: '' });
  const [page, setPage] = useState(1);
  const [correction, setCorrection] = useState(false);
  const employees = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees, enabled: section === 'history' });
  const timezone = useQuery({ queryKey: ['admin-attendance', 'timezone'], queryFn: getAttendanceTimezone, enabled: section === 'history' });
  const history = useQuery({ queryKey: ['admin-attendance', 'history', applied, page], queryFn: async () => {
    const filters = {
      ...(applied.employeeId ? { employeeId: applied.employeeId } : {}),
      ...(applied.from ? { from: applied.from } : {}),
      ...(applied.to ? { to: applied.to } : {}),
    };
    if (!applied.movementType) return getAttendanceHistory({ page, pageSize: 10, ...filters });

    // The history endpoints do not accept movementType. Load all matching days
    // before filtering so a selected movement is not limited to the visible page.
    const pageSize = 100;
    const first = await getAttendanceHistory({ page: 1, pageSize, ...filters });
    const pages = [first];
    while (pages.length * pageSize < first.total) {
      pages.push(await getAttendanceHistory({ page: pages.length + 1, pageSize, ...filters }));
    }
    return {
      ...first,
      items: pages.flatMap((result) => result.items),
      details: pages.flatMap((result) => result.details),
      page: 1,
      pageSize,
    };
  }, retry: false, enabled: section === 'history' });
  const busy = history.isFetching || employees.isFetching || timezone.isFetching;
  const failed = history.isError || employees.isError || timezone.isError;
  const ready = history.isSuccess && employees.isSuccess && timezone.isSuccess;
  const people = new Map(employees.data?.map((employee) => [employee.id, employee]));
  const rows = history.data?.details.flatMap((detail) => detail.effective?.movements.filter((movement) => !applied.movementType || movement.type === applied.movementType).map((movement) => ({
    movement, day: detail.effective!,
  })) ?? []) ?? [];
  const invalidDates = Boolean(startDate && endDate && startDate > endDate);
  const apply = () => {
    if (invalidDates) return;
    const next = { employeeId, from: startDate, to: endDate, movementType };
    if (JSON.stringify(next) === JSON.stringify(applied) && page === 1) void history.refetch();
    setApplied(next); setPage(1);
    if (employees.isError) void employees.refetch();
    void timezone.refetch();
  };

  const historyFilters = <div className="attendance-history-filters" role="group" aria-label="Filtros del historial" aria-describedby="attendance-history-availability">
    <CustomSelect aria-label="Trabajador" disabled={!employees.isSuccess} value={employeeId} onChange={setEmployeeId} options={[{ value: '', label: 'Todos los trabajadores' }, ...(employees.data?.map(employee => ({ value: employee.id, label: `${employee.fullName} · ${employee.employeeNumber}` })) ?? [])]} />
    <div className="attendance-history-type-filter"><CustomSelect aria-label="Tipo de movimiento" value={movementType} onChange={(value) => setMovementType(value as AttendanceMovementType | '')} options={[{ value: '', label: 'Tipo de movimiento' }, ...attendanceMovementTypeSchema.options.map(type => ({ value: type, label: movementPresentation[type].label }))]} /></div>
    <div className="attendance-history-dates">
      <label className="attendance-history-date"><span><img src={calendarIcon} alt="" />Fecha inicial</span><span className="attendance-history-date-value"><span aria-hidden="true">{startDate ? startDate.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input type="date" aria-label="Fecha inicial" value={startDate} max={endDate || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => setStartDate(event.target.value)} /></span></label>
      <img className="attendance-history-range" src={rangeSeparator} alt="" />
      <label className="attendance-history-date"><span><img src={calendarIcon} alt="" />Fecha final</span><span className="attendance-history-date-value"><span aria-hidden="true">{endDate ? endDate.split('-').reverse().join('/') : 'dd/mm/aa'}</span><img src={chevronIcon} alt="" /><input type="date" aria-label="Fecha final" value={endDate} min={startDate || undefined} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => setEndDate(event.target.value)} /></span></label>
    </div>
    <div className="attendance-history-filter-actions">
      <button type="button" className="attendance-history-clear" onClick={() => { setStartDate(''); setEndDate(''); setEmployeeId(''); setMovementType(''); setApplied({ employeeId: '', from: '', to: '', movementType: '' }); setPage(1); }}><img src={cleanIcon} alt="" />Limpiar filtros</button>
      <button type="button" className="attendance-history-apply" disabled={busy || invalidDates} onClick={apply} aria-describedby="attendance-history-availability"><img src={filterIcon} alt="" />Aplicar filtros</button>
    </div>
  </div>;

  return <section className={`attendance-history${section === 'overtime' ? ' is-overtime' : ''}`} aria-labelledby="attendance-history-title">
    {section === 'history' ? <><p className="attendance-history-filter-hint">Buscar por filtro...</p>{historyFilters}</> : null}
    <div className="attendance-history-heading">
      <h1 id="attendance-history-title">Historial de asistencia</h1>
      <div className="attendance-history-actions">
        {section === 'history' ? <>
        <button type="button" className="attendance-history-manage" onClick={() => setCorrection(true)}><img src={manageAttendanceIcon} alt="" />Gestionar asistencia</button>
        </> : <nav className="admin-overtime-subtabs" aria-label="Consultas de horas extra">
          {(['balances', 'periods', 'estimates'] as const).map((item) => <button key={item} type="button" className={overtimeView === item ? 'is-active' : ''} aria-selected={overtimeView === item} onClick={() => setOvertimeView(item)}>{item === 'balances' ? 'Balances' : item === 'periods' ? 'Periodos' : 'Estimaciones'}</button>)}
        </nav>}
      </div>
      <nav className="attendance-history-sections" aria-label="Secciones de asistencia">
      <button type="button" className={section === 'history' ? 'is-active' : ''} aria-selected={section === 'history'} onClick={() => setSection('history')}>Historial general</button>
      <button type="button" className={section === 'overtime' ? 'is-active' : ''} aria-selected={section === 'overtime'} onClick={() => setSection('overtime')}>Horas extra</button>
      </nav>
    </div>
    {section === 'overtime' ? <OvertimeAdminPanel view={overtimeView} /> : <>
    <div className="attendance-history-results">
      <div className="attendance-history-scroll" role="region" aria-label="Tabla de historial de asistencia" tabIndex={0}>
        <table className="attendance-history-table">
          <caption className="attendance-history-sr-only">Registros de asistencia</caption>
          <colgroup><col className="attendance-history-number" /><col className="attendance-history-name" />
            <col className="attendance-history-movement" /><col /><col /><col /><col /></colgroup>
          <thead><tr>{['Número', 'Nombre completo', 'Movimiento', 'Fecha', 'Hora', 'Plataforma', 'Motivo'].map((title) =>
            <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{ready && !failed ? rows.map(({ movement, day }) => <tr key={`${day.employeeId}-${day.workDate}-${movement.id}`}>
            <td>{people.get(day.employeeId)?.employeeNumber ?? '—'}</td>
            <td>{people.get(day.employeeId)?.fullName ?? '—'}</td>
            <td><span className="attendance-history-movement-label" style={{ color: movementPresentation[movement.type].color }}><span className="attendance-history-movement-icon" aria-hidden="true" style={{ maskImage: `url("${movementPresentation[movement.type].icon}")` }} />{movementPresentation[movement.type].label}</span>
              {!movement.includedInEffective || day.disposition === 'INVALIDATED' ? <small>Invalidado</small> : null}</td>
            <td>{new Intl.DateTimeFormat('es-MX', { timeZone: timezone.data, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(movement.effectiveAt))}</td>
            <td>{new Intl.DateTimeFormat('es-MX', { timeZone: timezone.data, hour: '2-digit', minute: '2-digit' }).format(new Date(movement.effectiveAt))}</td>
            <td title="Procedencia del movimiento">{movement.origin === 'ADMINISTRATIVE' ? 'Administrativa' : 'Ordinaria'}
              {movement.lastInterventionId ? <small>Con intervención</small> : null}</td>
            <td title={movement.reason ?? undefined}>{movement.reason ?? '—'}</td>
          </tr>) : null}</tbody>
        </table>
      </div>
      {ready && !failed ? <div className="attendance-history-day-details">
        {history.data.details.map((detail, index) => {
          const summary = history.data!.items[index];
          const meal = detail.effective?.meal ?? detail.original?.meal;
          if (!summary || !meal) return null;
          return <section key={`${summary.employeeId}-${summary.workDate}`} className="attendance-history-day-detail">
            <h2>{people.get(summary.employeeId)?.fullName ?? 'Trabajador'} · {summary.workDate.split('-').reverse().join('/')}</h2>
            <MealSummary meal={meal} timeZone={timezone.data!} />
          </section>;
        })}
      </div> : null}
      <p id="attendance-history-availability" className="attendance-history-empty" role="status">
        {busy ? 'Cargando historial de asistencia…' : failed ? 'No fue posible cargar el historial completo. Vuelve a aplicar los filtros para reintentar.' : ready && rows.length === 0
          ? 'No se encontraron registros de asistencia' : ''}
      </p>
      {invalidDates ? <p role="alert">La fecha inicial no puede ser posterior a la final.</p> : null}
      {ready && !failed && !applied.movementType && history.data.total > history.data.pageSize ? <nav className="attendance-history-pagination" aria-label="Paginación de jornadas">
        <button type="button" disabled={busy || page <= 1} onClick={() => setPage(page - 1)} aria-label="Anterior"><span className="attendance-history-page-arrow attendance-history-page-arrow-left" aria-hidden="true" /></button>
        <span aria-live="polite">Página {page} de {Math.max(1, Math.ceil(history.data.total / history.data.pageSize))}</span>
        <button type="button" disabled={busy || page * history.data.pageSize >= history.data.total} onClick={() => setPage(page + 1)} aria-label="Siguiente"><span className="attendance-history-page-arrow" aria-hidden="true" /></button>
      </nav> : null}
    </div>
    {correction ? <AttendanceCorrectionModal employees={employees.data ?? []} initialEmployeeId={employeeId || undefined} initialDate={startDate || endDate || undefined} onClose={() => setCorrection(false)} onCompleted={() => { setCorrection(false); void history.refetch(); }} /> : null}
    </>}
  </section>;
}
