import { getOwnAttendanceState, getOwnDayHistory, getOwnOvertime } from '../api/employeeAttendance';
import type { AttendanceMovementType, PersonalState } from '@checador/contracts';
import { EmployeeAttendanceActions } from '../components/employee/EmployeeAttendanceActions';
import { isEmployeeZoneError, useRegisterEmployeeMovement } from '../components/employee/useEmployeeAttendance';
import { useEffect, useState } from 'react';
import { operationalStatePresentation, movementPresentation } from '../presentation/attendance';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { logout } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import logoutIcon from '../assets/icons/employee-logout.svg';
import menuIcon from '../assets/icons/menu-burger.svg';
import refreshIcon from '../assets/icons/employee-refresh.svg';
import figmaLocationIcon from '../assets/icons/employee-location-ripple.svg';
import figmaWorkingIcon from '../assets/icons/employee-briefcase-clock.svg';
import mealReminderIcon from '../assets/icons/employee-meal-reminder.svg';
import mealStateIcon from '../assets/icons/employee-meal-state.svg';
import '../components/admin/AdminDashboardLayout.css';
import './EmployeePage.css';
import { PushNotificationsSection } from '../components/employee/PushNotificationsSection';
import { removeLocalPushSubscription } from '../api/push';

function filterEmployeeAvailableMovements(movements: AttendanceMovementType[], scheduledEndAt: string | null | undefined, serverTime: string | null | undefined, overtimeIsActive: boolean) {
  const scheduledEndReached = Boolean(scheduledEndAt && serverTime && Date.parse(serverTime) >= Date.parse(scheduledEndAt));
  return movements.filter(type => type !== 'CHECK_OUT' || overtimeIsActive || scheduledEndReached);
}

function isPersonalState(value: Awaited<ReturnType<typeof getOwnAttendanceState>> | undefined): value is PersonalState {
  return Boolean(value && 'meal' in value && 'serverTime' in value);
}

export function EmployeeLayout() {
  const { session, setSession } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const signOut = useMutation({
    mutationFn: () => logout(session!.csrfToken),
    onSuccess: async () => {
      try { await removeLocalPushSubscription(); } finally {
        window.localStorage.removeItem('on-time:push-device-id');
        setSession(null);
        navigate('/login', { replace: true });
      }
    },
  });
  return <div className="admin-dashboard employee-page">
    <header className="employee-header">
      <div className="employee-header-inner">
        <details className="employee-menu">
          <summary aria-label="Menú de cuenta"><img src={menuIcon} alt="" /></summary>
          <Link to="/account/password" state={{ from: location.pathname }}>Cambiar contraseña</Link>
          {location.pathname !== '/account/password' ? <PushNotificationsSection /> : null}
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
      {location.pathname !== '/account/password' ? <div className="employee-workspace">
        <nav className="employee-tabs" aria-label="Navegación del trabajador">
          <NavLink to="/employee" end>Estado actual</NavLink>
          <NavLink to="/employee/history">Historial</NavLink>
        </nav>
        <Outlet />
      </div> : <Outlet />}
    </main>
  </div>;
}

export function EmployeeStatusPage() {
  const { session } = useAuth();
  const state = useQuery({ queryKey: ['employee-attendance', session?.user.id, session?.user.roles],
    queryFn: () => getOwnAttendanceState(session!.user), enabled: Boolean(session), retry: false, staleTime: 0, gcTime: 0 });
  const day = useQuery({ queryKey: ['employee-day', session?.user.id, state.data?.employeeId, state.data?.workDate, state.dataUpdatedAt],
    queryFn: () => getOwnDayHistory(state.data!), enabled: state.isSuccess && !state.isFetching, refetchOnWindowFocus: false, retry: false });
  const overtime = useQuery({ queryKey: ['employee-overtime', session?.user.id], queryFn: getOwnOvertime, enabled: Boolean(session), refetchOnWindowFocus: false, retry: false, staleTime: 0, gcTime: 0 });
  const movement = useRegisterEmployeeMovement();
  const current = state.isSuccess ? state.data : undefined;
  const personal = isPersonalState(current) ? current : undefined;
  const timing = personal ? { serverTime: personal.serverTime, scheduledEndAt: personal.scheduledEndAt, nextStateChangeAt: personal.nextStateChangeAt } : undefined;
  const overtimeInfo = overtime.data;
  const isFinishedState = current?.dayStatus === 'COMPLETED' || current?.dayStatus === 'INCOMPLETE';
  const isEntryState = !isFinishedState && current?.operationalState === 'OUTSIDE' && current.availableMovements.includes('CHECK_IN');
  const isWorking = current?.operationalState === 'WORKING';
  const isOnMeal = current?.operationalState === 'ON_MEAL';
  const overtimeCanStart = current?.availableMovements.includes('OVERTIME_START') ?? false;
  const overtimeIsActive = overtimeInfo?.status === 'ACTIVE';
  const overtimeAvailabilityState = overtimeCanStart && !overtimeIsActive;
  const visual = current ? operationalStatePresentation[current.operationalState] : undefined;
  const statusTitle = isEntryState ? 'Registra tu entrada' : 'Tu estado actual';
  const visualColor = isFinishedState ? '#c25f5f' : overtimeAvailabilityState ? '#c25f5f' : isWorking ? '#5fc2b7' : isOnMeal ? '#df9f64' : visual?.color;
  const availableMovements = current ? (isWorking ? current.availableMovements.filter(type => type !== 'CHECK_IN') : current.availableMovements) : [];
  const visibleAvailableMovements = filterEmployeeAvailableMovements(availableMovements, timing?.scheduledEndAt, timing?.serverTime, overtimeIsActive);
  const canRenderOvertimeAction = availableMovements.includes('OVERTIME_START');
  const busy = state.isFetching || day.isFetching;
  const history = current && day.isSuccess ? day.data : undefined;
  const effective = history?.effective;
  const movements = [...(effective?.movements ?? [])].sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  const checkIn = effective?.movements.find(movement => movement.type === 'CHECK_IN');
  const scheduledStartAt = history?.original?.scheduledStartAt;
  const lateMinutes = isWorking && checkIn?.classification === 'LATE' && scheduledStartAt
    ? Math.max(0, Math.round((Date.parse(checkIn.effectiveAt) - Date.parse(scheduledStartAt)) / 60000))
    : null;
  const mealAvailable = availableMovements.includes('MEAL_START');
  const mealReminderKey = current ? `on-time:meal-reminder:${current.employeeId}:${current.workDate}` : null;
  const [mealReminderOpen, setMealReminderOpen] = useState(false);
  const [lastAttemptedMovement, setLastAttemptedMovement] = useState<AttendanceMovementType | null>(null);
  // El contrato propio no expone la zona horaria de la instalación; se evita presentar la hora local del navegador.
  const time = (instant: string | number) => new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(instant)) + ' UTC';
  const stateError = state.error instanceof ApiClientError ? state.error.message : 'No fue posible consultar tu estado. Intenta actualizar.';
  const dayError = day.error instanceof ApiClientError ? day.error.message : 'No fue posible consultar los movimientos. Intenta actualizar.';
  useEffect(() => {
    if (!timing?.serverTime) return;
    const now = Date.parse(timing.serverTime);
    const refreshTargets = [timing.nextStateChangeAt, timing.scheduledEndAt]
      .filter((value): value is string => value !== null)
      .map(value => Date.parse(value))
      .filter(value => value > now);
    if (!refreshTargets.length) return;
    const delay = Math.min(...refreshTargets) - now + 50;
    const timer = window.setTimeout(() => { void Promise.all([state.refetch(), overtime.refetch()]); }, delay);
    return () => window.clearTimeout(timer);
  }, [timing?.nextStateChangeAt, timing?.scheduledEndAt, timing?.serverTime, state.refetch, overtime.refetch]);
  useEffect(() => {
    if (!mealAvailable || !mealReminderKey || window.sessionStorage.getItem(mealReminderKey)) return;
    window.sessionStorage.setItem(mealReminderKey, 'shown');
    setMealReminderOpen(true);
  }, [mealAvailable, mealReminderKey]);
  const formatScheduledTime = (instant: string | null | undefined) => instant ? time(instant) : 'No configurado';
  const formatMinutes = (minutes: number | null | undefined) => minutes == null ? 'No disponible' : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  const registerMovement = (type: AttendanceMovementType, reason?: string) => {
    setLastAttemptedMovement(type);
    movement.mutate({ type, ...(reason === undefined ? {} : { reason }) });
  };
  return <section className="employee-status" aria-labelledby="employee-status-title" aria-busy={busy}>
    <div className="employee-current">
      <h1 id="employee-status-title">{statusTitle}</h1>
      {isEntryState ? <p className="employee-last-update">Última actualización: {current ? time(state.dataUpdatedAt) : '—'}</p> : null}
      <div className={isEntryState ? 'employee-unknown employee-unknown-entry' : isFinishedState ? 'employee-unknown employee-finished' : overtimeAvailabilityState ? 'employee-unknown employee-overtime-available' : isWorking ? 'employee-unknown employee-working' : isOnMeal ? 'employee-unknown employee-meal' : 'employee-unknown'} style={visualColor ? { color: visualColor } : undefined}>
        {isEntryState ? <img className="employee-state-icon employee-location-icon" src={figmaLocationIcon} alt="Ubicación" />
          : isFinishedState || overtimeAvailabilityState ? <img className="employee-state-icon" src={operationalStatePresentation.OUTSIDE.icon} alt="" />
            : current?.operationalState === 'WORKING' ? <img className="employee-state-icon" src={figmaWorkingIcon} alt="" />
            : isOnMeal ? <img className="employee-state-icon" src={mealStateIcon} alt="" />
            : visual ? <img className="employee-state-icon" src={visual.icon} alt="" /> : <span className="employee-unknown-mark" aria-hidden="true">—</span>}
        {!isEntryState ? <p>{isFinishedState || overtimeAvailabilityState ? 'Fin de jornada' : visual?.label ?? (state.isPending ? 'Consultando estado…' : 'Estado no disponible')}</p> : null}
        {lateMinutes && lateMinutes > 0 ? <p className="employee-late-note">{lateMinutes === 1 ? '1 minuto tarde' : `${lateMinutes} minutos tarde`}</p> : null}
      </div>
      {!isEntryState ? <button className="employee-refresh" type="button" disabled={busy} onClick={() => void state.refetch()} aria-describedby="employee-state-availability">
        <img src={refreshIcon} alt="" />{busy ? 'Actualizando…' : isFinishedState || isWorking ? `Última actualización: ${current ? time(timing?.serverTime ?? state.dataUpdatedAt) : '—'}` : 'Actualizar'}
      </button> : null}
      <p id="employee-state-availability" className="employee-availability" role={state.isError ? 'alert' : 'status'}>
        {state.isError ? stateError : isFinishedState ? current?.dayStatus === 'INCOMPLETE' ? 'Jornada cerrada automáticamente; no se registró una salida definitiva.' : 'Para registrar tu siguiente asistencia espera tu siguiente turno laboral.' : current ? `Fecha laboral: ${current.workDate}. ${current.dayStatus === 'OPEN' ? 'Jornada abierta.' : 'Sin jornada ordinaria registrada.'}` : 'Consultando tu jornada…'}
      </p>
      {current ? <>
        {!isFinishedState ? <div className="employee-schedule-summary" aria-label="Información de la jornada"><p><span>Horario laboral</span><strong>{formatScheduledTime(personal?.scheduledStartAt)} – {formatScheduledTime(personal?.scheduledEndAt)}</strong></p><p><span>Horario de comida</span><strong>{personal?.meal.scheduled ? `${formatScheduledTime(personal.meal.scheduledStartAt)} – ${formatScheduledTime(personal.meal.scheduledEndAt)}` : 'No programado'}</strong></p>{personal?.nextStateChangeAt ? <p><span>Próximo cambio</span><strong>{formatScheduledTime(personal.nextStateChangeAt)}</strong></p> : null}{personal?.restriction ? <p className="employee-error"><span>Restricción</span><strong>{personal.restriction}</strong></p> : null}</div> : null}
        {!isFinishedState && (overtimeCanStart || overtimeIsActive) ? <section className="employee-overtime-summary" aria-labelledby="employee-overtime-title"><h2 id="employee-overtime-title">{overtimeIsActive ? 'Horas extras en curso' : 'Horas extras'}</h2>{overtimeCanStart && !overtimeIsActive ? <p><span>Disponible hoy</span><strong>{formatMinutes(overtimeInfo?.availableTodayMinutes)}</strong></p> : null}{overtimeIsActive ? <><p><span>Inicio</span><strong>{formatScheduledTime(overtimeInfo?.startedAt)}</strong></p><p><span>Finaliza a más tardar</span><strong>{formatScheduledTime(overtimeInfo?.authorizedUntil)}</strong></p>{overtimeInfo?.recognizedMinutes != null ? <p><span>Tiempo reconocido</span><strong>{formatMinutes(overtimeInfo.recognizedMinutes)}</strong></p> : null}</> : null}</section> : null}
        {isEmployeeZoneError(movement.error) ? <p className="employee-zone-error" role="alert">{lastAttemptedMovement === 'MEAL_END' ? 'Ubícate en tu zona permitida al finalizar.' : 'Ubícate en tu zona autorizada para registrar el movimiento.'}</p> : null}
        {!isFinishedState && (visibleAvailableMovements.length || movement.isPending || movement.error || movement.data) ? <EmployeeAttendanceActions availableMovements={visibleAvailableMovements} overtimeAvailableMinutes={canRenderOvertimeAction ? overtimeInfo?.availableTodayMinutes : undefined} isPending={movement.isPending} error={isEmployeeZoneError(movement.error) ? undefined : movement.error} successMovement={movement.data?.movement.type} onMovement={registerMovement} /> : null}
      </> : null}
    </div>
    <section className="employee-day" aria-labelledby="employee-day-title">
      <div className="employee-day-heading"><h2 id="employee-day-title">Historial del día</h2><time dateTime={current?.workDate}>{current ? current.workDate.split('-').reverse().join('/') : '—'}</time></div>
      {!current ? <p className="employee-availability">{state.isError ? 'Historial no disponible.' : 'Consultando tu jornada…'}</p>
        : day.isPending ? <p className="employee-availability" role="status">Cargando movimientos…</p>
        : day.isError ? <p className="employee-error" role="alert">{dayError}</p>
        : <>
          <p className="employee-availability employee-timezone-note">Horas en UTC; la zona horaria de la instalación no está disponible para el trabajador.</p>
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
    {mealReminderOpen ? <div className="employee-meal-reminder-backdrop" role="presentation"><section className="employee-meal-reminder-modal" role="dialog" aria-modal="true" aria-labelledby="employee-meal-reminder-title"><div className="employee-meal-reminder-content"><img src={mealReminderIcon} alt="" /><h2 id="employee-meal-reminder-title">Recuerda no saltar tu horario de comida</h2></div><button type="button" onClick={() => setMealReminderOpen(false)}>Cerrar</button></section></div> : null}
  </section>;
}

export { EmployeeHistoryPage } from './EmployeeHistoryPage';
