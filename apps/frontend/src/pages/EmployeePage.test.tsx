import { attendanceExamples, attendanceHistoryDetailSchema, authenticatedSessionSchema, overtimeBalanceSchema, personalStateSchema, type Role } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { getCurrentSession, login, logout, changePassword } from '../api/auth';

import { getAttendanceHistory } from '../api/attendanceHistory';
vi.mock('../api/attendanceHistory', () => ({ getAttendanceHistory: vi.fn() }));
import { getOwnAttendanceState, getOwnDayHistory, getOwnOvertime } from '../api/employeeAttendance';
vi.mock('../api/employeeAttendance', async importOriginal => {
  const original = await importOriginal<typeof import('../api/employeeAttendance')>();
  return { ...original, getOwnAttendanceState: vi.fn(), getOwnDayHistory: vi.fn(), getOwnOvertime: vi.fn() };
});
vi.mock('../api/push', () => ({
  getPushConfig: vi.fn().mockResolvedValue({ enabled: false, publicKey: null }),
  getPushDevices: vi.fn().mockResolvedValue([]),
  registerPushSubscription: vi.fn(), deletePushDevice: vi.fn(),
  removeLocalPushSubscription: vi.fn().mockResolvedValue(undefined), base64UrlToBytes: vi.fn(),
}));
import { getPushConfig, removeLocalPushSubscription } from '../api/push';

vi.mock('../api/auth', () => ({ getCurrentSession: vi.fn(), login: vi.fn(), logout: vi.fn(), changePassword: vi.fn() }));
const session = authenticatedSessionSchema.parse({ user: {
  id: '00000000-0000-4000-8000-000000000001', username: 'employee.test', displayName: 'Trabajador de prueba',
  enabled: true, mustChangePassword: false, roles: ['EMPLOYEE'],
  createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
}, csrfToken: 'a'.repeat(64) });
function personalState(overrides: Record<string, unknown> = {}) {
  return personalStateSchema.parse({
    ...attendanceExamples.state,
    dayId: null,
    dayStatus: null,
    operationalState: 'OUTSIDE',
    availableMovements: ['CHECK_IN'],
    overtime: {
      employeeId: attendanceExamples.state.employeeId, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20',
      dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0,
      availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null,
      startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null,
    },
    meal: { scheduled: false, scheduledStartAt: null, scheduledEndAt: null, startedAt: null, returnedAt: null, scheduledMinutes: 0, returnToleranceMinutes: 0, actualMinutes: null, deductibleMinutes: null, lateMinutes: null, excessMinutes: null, grossMinutes: null, permissionMinutes: null, netMinutes: null, incidents: [] },
    nextStateChangeAt: null, employeeStatus: 'ACTIVE', scheduledStartAt: null, scheduledEndAt: null,
    serverTime: '2030-01-15T15:00:00.000Z', restriction: null, ...overrides,
  });
}
function renderApp(path = '/') {
  window.history.replaceState({}, '', path);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
}
beforeEach(() => {
  vi.mocked(getPushConfig).mockResolvedValue({ enabled: false, publicKey: null });
  vi.mocked(removeLocalPushSubscription).mockResolvedValue(undefined);
  vi.mocked(getAttendanceHistory).mockResolvedValue({ items: [], details: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState());
  vi.mocked(getOwnDayHistory).mockResolvedValue(null);
  vi.mocked(getOwnOvertime).mockResolvedValue(overtimeBalanceSchema.parse({
    employeeId: attendanceExamples.state.employeeId, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null,
    startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null,
  }));
  vi.mocked(getCurrentSession).mockResolvedValue(session);
  vi.mocked(logout).mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

it('redirige al trabajador y navega al historial sin consultar catálogos ni inventar estados', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  renderApp();
  expect(await screen.findByRole('heading', { name: 'Registra tu entrada' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/employee');
  expect(screen.getByRole('img', { name: 'Ubicación' })).toBeInTheDocument();
  expect(await screen.findByText('No hay movimientos registrados para este día.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Cambiar contraseña' })).toHaveAttribute('href', '/account/password');
  fireEvent.click(screen.getByRole('link', { name: 'Historial' }));
  expect(await screen.findByRole('heading', { name: 'Historial de asistencia' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/employee/history');
  expect(screen.getByRole('combobox', { name: 'Tipo de movimiento' })).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: '2030-01-01' } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: '2030-01-31' } });
  expect(screen.getByLabelText('Fecha final')).toHaveAttribute('min', '2030-01-01');
  expect(screen.getByLabelText('Fecha inicial')).toHaveAttribute('max', '2030-01-31');
  expect(await screen.findByText('No se encontraron registros para estas fechas.')).toBeInTheDocument();
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('muestra el retraso real de la entrada cuando el backend la clasifica como tardía', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ scheduledStartAt: attendanceExamples.day.scheduledStartAt, operationalState: 'WORKING', availableMovements: ['CHECK_OUT'] }));
  vi.mocked(getOwnDayHistory).mockResolvedValue(attendanceHistoryDetailSchema.parse({
    original: { ...attendanceExamples.day, movements: [] },
    effective: { employeeId: attendanceExamples.state.employeeId, workDate: attendanceExamples.state.workDate, originalDayId: attendanceExamples.day.id, disposition: 'ATTENDANCE', status: 'OPEN', revision: 1, justification: null, latestInterventionId: null, movements: [{
      id: '00000000-0000-4000-8000-000000000501', type: 'CHECK_IN', effectiveAt: '2030-01-15T15:27:00.000Z', reason: null, classification: 'LATE', origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null,
      originalEvidence: { receivedAt: '2030-01-15T15:27:01.000Z', recordedAt: '2030-01-15T15:27:01.000Z', latitude: '19.4', longitude: '-99.1', distanceMeters: '12', zoneId: attendanceExamples.day.zoneId, zoneVersionId: '00000000-0000-4000-8000-000000000302' },
    }] },
    interventions: [],
  }));
  renderApp('/employee');
  expect(await screen.findByText('27 minutos tarde')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Tu estado actual' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Entrar en jornada' })).not.toBeInTheDocument();
});

it.each<Role>(['ADMIN', 'AUDITOR'])('deniega acceso directo al historial a %s sin EMPLOYEE', async (role) => {
  vi.mocked(getCurrentSession).mockResolvedValue({ ...session, user: { ...session.user, roles: [role] } });
  renderApp('/employee/history');
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
});

it('conserva el inicio de ADMIN cuando también tiene EMPLOYEE', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue({ ...session, user: { ...session.user, roles: ['ADMIN', 'EMPLOYEE'] } });
  renderApp();
  expect(await screen.findByRole('heading', { name: 'Estado actual de personal' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
});

it('mantiene el cambio obligatorio de contraseña y después abre la vista del trabajador', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue({ ...session, user: { ...session.user, mustChangePassword: true } });
  vi.mocked(changePassword).mockResolvedValue(session);
  renderApp('/employee/history');
  expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'temporal-prueba-123' } });
  fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'definitiva-prueba-456' } });
  fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), { target: { value: 'definitiva-prueba-456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(await screen.findByRole('heading', { name: 'Registra tu entrada' })).toBeInTheDocument();
});

it('permite reintentar logout sin perder la sesión ni revelar errores internos', async () => {
  vi.mocked(logout).mockRejectedValueOnce(new Error('private error'));
  vi.mocked(getCurrentSession).mockResolvedValue(session);
  renderApp('/employee');
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cerrar sesión');
  expect(screen.getByText('Hola, Trabajador de prueba')).toBeInTheDocument();
  vi.mocked(getCurrentSession).mockResolvedValue(null);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(2));
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(screen.queryByText('Hola, Trabajador de prueba')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });
  expect(removeLocalPushSubscription).toHaveBeenCalledTimes(1);
  expect(logout).toHaveBeenLastCalledWith(session.csrfToken);
});

it('redirige después de iniciar sesión', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue(null);
  vi.mocked(login).mockResolvedValue(session);
  renderApp('/login');
  fireEvent.change(await screen.findByLabelText('Usuario'), { target: { value: 'employee.test' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'password-prueba-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));
  expect(await screen.findByRole('heading', { name: 'Registra tu entrada' })).toBeInTheDocument();
});

it('integra el cambio voluntario y cancela hacia el historial de origen', async () => {
  renderApp('/employee/history');
  fireEvent.click(await screen.findByRole('link', { name: 'Cambiar contraseña' }));
  expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument();
  expect(screen.getAllByRole('banner')).toHaveLength(1);
  expect(screen.getByText('Hola, Trabajador de prueba')).toBeInTheDocument();
  expect(screen.queryByText('Checador')).not.toBeInTheDocument();
  expect(screen.queryByText('Seguridad')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Navegación del trabajador' })).not.toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'ON TIME' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(window.location.pathname).toBe('/employee/history');
  expect(changePassword).not.toHaveBeenCalled();
});

it('muestra permiso, movimientos administrativos y actualiza estado e historial', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ dayId: attendanceExamples.day.id, dayStatus: 'OPEN', operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN', 'CHECK_OUT'] }));
  vi.mocked(getOwnDayHistory).mockResolvedValue(attendanceHistoryDetailSchema.parse({ original: null, interventions: [], effective: {
    employeeId: attendanceExamples.state.employeeId, workDate: attendanceExamples.state.workDate, originalDayId: null, disposition: 'ATTENDANCE', status: 'OPEN', revision: 1, justification: null, latestInterventionId: null,
    movements: [{ id: '00000000-0000-4000-8000-000000000501', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T18:00:00.000Z', reason: 'Asunto personal', classification: null, origin: 'ADMINISTRATIVE', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null }],
  } }));
  renderApp('/employee');
  expect(await screen.findByText('En salida temporal')).toBeInTheDocument();
  expect(await screen.findByText('Asunto personal')).toBeInTheDocument();
  expect(screen.getByText('Salida temporal')).toBeInTheDocument();
  expect(screen.getByText('18:00 UTC')).toBeInTheDocument();
  expect(screen.getByText(/Jornada abierta/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  expect(getOwnAttendanceState).toHaveBeenCalledTimes(2);
  expect(getOwnDayHistory).toHaveBeenCalledTimes(2);
});

it('muestra todos los permisos y movimientos de comida de la jornada sin duplicarlos', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ dayId: attendanceExamples.day.id, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'MEAL_START'] }));
  vi.mocked(getOwnDayHistory).mockResolvedValue(attendanceHistoryDetailSchema.parse({ original: { ...attendanceExamples.day, movements: [] }, interventions: [], effective: {
    employeeId: attendanceExamples.state.employeeId, workDate: attendanceExamples.state.workDate, originalDayId: attendanceExamples.day.id, disposition: 'ATTENDANCE', status: 'OPEN', revision: 1, justification: null, latestInterventionId: null,
    movements: [
      { id: '00000000-0000-4000-8000-000000001201', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T16:00:00.000Z', reason: 'Trámite uno', classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
      { id: '00000000-0000-4000-8000-000000001202', type: 'TEMPORARY_RETURN', effectiveAt: '2030-01-15T17:00:00.000Z', reason: null, classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
      { id: '00000000-0000-4000-8000-000000001203', type: 'MEAL_START', effectiveAt: '2030-01-15T18:00:00.000Z', reason: null, classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
      { id: '00000000-0000-4000-8000-000000001204', type: 'MEAL_END', effectiveAt: '2030-01-15T19:00:00.000Z', reason: null, classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
    ],
  } }));
  renderApp('/employee');
  expect(await screen.findByText('Trámite uno')).toBeInTheDocument();
  const movementLabels = screen.getAllByRole('listitem').map(item => item.querySelector('span')?.textContent);
  expect(movementLabels).toEqual(['Salida temporal', 'Regreso de salida temporal', 'Inicio de comida', 'Regreso de comida']);
  expect(screen.getByText('16:00 UTC')).toBeInTheDocument();
  expect(screen.getByText('17:00 UTC')).toBeInTheDocument();
  expect(screen.getByText('18:00 UTC')).toBeInTheDocument();
  expect(screen.getByText('19:00 UTC')).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
});

it('muestra únicamente el regreso temporal cuando el estado operativo es permiso', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ dayId: attendanceExamples.day.id, dayStatus: 'OPEN', operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN'] }));
  renderApp('/employee');
  expect(await screen.findByText('En salida temporal')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finalizar salida temporal' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Registrar salida temporal' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tomar almuerzo' })).not.toBeInTheDocument();
});

it('muestra únicamente finalizar comida cuando el estado operativo es almuerzo', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({
    dayId: attendanceExamples.day.id,
    dayStatus: 'OPEN',
    operationalState: 'ON_MEAL',
    availableMovements: ['MEAL_END'],
    meal: { scheduled: true, scheduledStartAt: '2030-01-15T18:00:00.000Z', scheduledEndAt: '2030-01-15T19:00:00.000Z', startedAt: '2030-01-15T18:05:00.000Z', returnedAt: null, scheduledMinutes: 60, returnToleranceMinutes: 10, actualMinutes: null, deductibleMinutes: null, lateMinutes: null, excessMinutes: null, grossMinutes: null, permissionMinutes: null, netMinutes: null, incidents: [] },
    nextStateChangeAt: '2030-01-15T19:00:00.000Z',
  }));
  renderApp('/employee');
  expect(await screen.findByText('En almuerzo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finalizar almuerzo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tomar almuerzo' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Registrar salida temporal' })).not.toBeInTheDocument();
});

it('presenta las horas extraordinarias sólo cuando el backend ofrece OVERTIME_START', async () => {
  const overtime = overtimeBalanceSchema.parse({
    employeeId: attendanceExamples.state.employeeId, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: 480, weeklyConsumedMinutes: 120, weeklyRemainingMinutes: 360,
    availableTodayMinutes: 150, canStart: true, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null,
    startWindowClosesAt: '2030-01-15T23:00:00.000Z', startedAt: null, authorizedUntil: null, recognizedMinutes: null,
  });
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ operationalState: 'WORKING', availableMovements: ['OVERTIME_START', 'CHECK_OUT'], overtime }));
  vi.mocked(getOwnOvertime).mockResolvedValue(overtime);
  renderApp('/employee');

  expect(await screen.findByRole('button', { name: 'Realizar horas extras (+2 h 30 min)' })).toBeInTheDocument();
  expect(screen.getByText('Disponible hoy')).toBeInTheDocument();
  expect(screen.getByText('2 h 30 min')).toBeInTheDocument();
});

it('presenta un periodo extraordinario activo con sus límites del backend y no ofrece iniciar otro', async () => {
  const overtime = overtimeBalanceSchema.parse({
    employeeId: attendanceExamples.state.employeeId, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 120, weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0, canStart: false, restriction: null, status: 'ACTIVE', startWindowOpensAt: null,
    startWindowClosesAt: null, startedAt: '2030-01-15T22:00:00.000Z', authorizedUntil: '2030-01-16T00:00:00.000Z', recognizedMinutes: 45,
  });
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ operationalState: 'WORKING', availableMovements: ['CHECK_OUT'], overtime }));
  vi.mocked(getOwnOvertime).mockResolvedValue(overtime);
  renderApp('/employee');

  expect(await screen.findByRole('heading', { name: 'Horas extras en curso' })).toBeInTheDocument();
  expect(screen.getByText('22:00 UTC')).toBeInTheDocument();
  expect(screen.getByText('00:00 UTC')).toBeInTheDocument();
  expect(await screen.findByText('0 h 45 min')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finalizar jornada' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Realizar horas extras/ })).not.toBeInTheDocument();
});

it('presenta un cierre automático de horas extra sin fabricar CHECK_OUT ni nuevas ubicaciones', async () => {
  const overtime = overtimeBalanceSchema.parse({
    employeeId: attendanceExamples.state.employeeId, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: 480, weeklyConsumedMinutes: 240, weeklyRemainingMinutes: 240,
    availableTodayMinutes: 0, canStart: false, restriction: 'OVERTIME_DAY_CLOSED', status: 'AUTO_CLOSED',
    startWindowOpensAt: null, startWindowClosesAt: null, startedAt: '2030-01-15T22:00:00.000Z',
    authorizedUntil: '2030-01-16T00:00:00.000Z', recognizedMinutes: 120,
  });
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ dayStatus: 'INCOMPLETE', operationalState: 'OUTSIDE', availableMovements: [], overtime }));
  vi.mocked(getOwnOvertime).mockResolvedValue(overtime);
  renderApp('/employee');

  expect(await screen.findByText('Jornada cerrada automáticamente; no se registró una salida definitiva.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Finalizar jornada' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Realizar horas extras/ })).not.toBeInTheDocument();
});

it('presenta el inicio y la finalización de horas extra en el historial personal sin duplicarlos', async () => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue(personalState({ dayId: attendanceExamples.day.id, dayStatus: 'OPEN', operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'] }));
  vi.mocked(getOwnDayHistory).mockResolvedValue(attendanceHistoryDetailSchema.parse({
    original: { ...attendanceExamples.day, movements: [] }, interventions: [], effective: {
      employeeId: attendanceExamples.state.employeeId, workDate: attendanceExamples.state.workDate, originalDayId: attendanceExamples.day.id,
      disposition: 'ATTENDANCE', status: 'COMPLETED', revision: 1, justification: null, latestInterventionId: null,
      movements: [
        { id: '00000000-0000-4000-8000-000000001120', type: 'OVERTIME_START', effectiveAt: '2030-01-15T22:00:00.000Z', reason: null, classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
        { id: '00000000-0000-4000-8000-000000001121', type: 'CHECK_OUT', effectiveAt: '2030-01-16T00:00:00.000Z', reason: null, classification: 'AFTER_SCHEDULE', origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null },
      ],
    },
  }));
  renderApp('/employee');

  expect(await screen.findByText('Inicio de horas extra')).toBeInTheDocument();
  expect(screen.getByText('Salida definitiva')).toBeInTheDocument();
  expect(screen.getByText('22:00 UTC')).toBeInTheDocument();
  expect(screen.getByText('00:00 UTC')).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});

it('aplica fechas en servidor, valida el rango y consulta únicamente el UUID propio', async () => {
  renderApp('/employee/history');
  expect(await screen.findByText('No se encontraron registros de asistencia.')).toBeInTheDocument();
  expect(getAttendanceHistory).toHaveBeenLastCalledWith({ employeeId: attendanceExamples.state.employeeId, page: 1, pageSize: 10 });
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: '2030-01-20' } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: '2030-01-10' } });
  expect(screen.getByText('El intervalo de fechas no es válido.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: '2030-01-31' } });
  await waitFor(() => expect(getAttendanceHistory).toHaveBeenLastCalledWith({ employeeId: attendanceExamples.state.employeeId, page: 1, pageSize: 10, from: '2030-01-20', to: '2030-01-31' }));
});

it('agrupa por fecha laboral y pagina jornadas incluso sin movimientos ordinarios', async () => {
  const detail = attendanceHistoryDetailSchema.parse({ original: null, interventions: [], effective: {
    employeeId: attendanceExamples.state.employeeId, workDate: '2030-01-15', originalDayId: null, disposition: 'ATTENDANCE', status: 'COMPLETED', revision: 1, justification: null, latestInterventionId: null,
    movements: [{ id: '00000000-0000-4000-8000-000000000501', type: 'CHECK_OUT', effectiveAt: '2030-01-16T00:00:00.000Z', reason: 'Salida reconocida', classification: null, origin: 'ADMINISTRATIVE', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null }],
  } });
  vi.mocked(getAttendanceHistory).mockResolvedValue({ items: [{ employeeId: attendanceExamples.state.employeeId, workDate: '2030-01-15', originalDayId: null, disposition: 'ATTENDANCE', status: 'COMPLETED', revision: 1, hasInterventions: true }], details: [detail], page: 1, pageSize: 10, total: 11 });
  renderApp('/employee/history');
  expect(await screen.findByRole('heading', { name: /15 de enero de 2030/ })).toBeInTheDocument();
  expect(screen.getByText('Salida definitiva')).toBeInTheDocument();
  expect(screen.getByText(/12:00/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  await waitFor(() => expect(getAttendanceHistory).toHaveBeenLastCalledWith({ employeeId: attendanceExamples.state.employeeId, page: 2, pageSize: 10 }));
});

it('permite reintentar un error de historial sin presentarlo como vacío', async () => {
  vi.mocked(getAttendanceHistory).mockRejectedValueOnce(new Error('Fallo de consulta'));
  renderApp('/employee/history');
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible consultar el historial');
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  expect(await screen.findByText('No se encontraron registros de asistencia.')).toBeInTheDocument();
});
