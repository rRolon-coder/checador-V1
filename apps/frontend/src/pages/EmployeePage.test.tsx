import { attendanceExamples, attendanceHistoryDetailSchema, authenticatedSessionSchema, type Role } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { getCurrentSession, login, logout, changePassword } from '../api/auth';

import { getOwnAttendanceState, getOwnDayHistory } from '../api/employeeAttendance';
vi.mock('../api/employeeAttendance', () => ({ getOwnAttendanceState: vi.fn(), getOwnDayHistory: vi.fn() }));

vi.mock('../api/auth', () => ({ getCurrentSession: vi.fn(), login: vi.fn(), logout: vi.fn(), changePassword: vi.fn() }));
const session = authenticatedSessionSchema.parse({ user: {
  id: '00000000-0000-4000-8000-000000000001', username: 'employee.test', displayName: 'Trabajador de prueba',
  enabled: true, mustChangePassword: false, roles: ['EMPLOYEE'],
  createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
}, csrfToken: 'a'.repeat(64) });
function renderApp(path = '/') {
  window.history.replaceState({}, '', path);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
}
beforeEach(() => {
  vi.mocked(getOwnAttendanceState).mockResolvedValue({ ...attendanceExamples.state, dayId: null, dayStatus: null, operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'] });
  vi.mocked(getOwnDayHistory).mockResolvedValue(null);
  vi.mocked(getCurrentSession).mockResolvedValue(session);
  vi.mocked(logout).mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

it('redirige al trabajador y navega al historial sin consultar catálogos ni inventar estados', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  renderApp();
  expect(await screen.findByRole('heading', { name: 'Tu estado actual es' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/employee');
  expect(await screen.findByText('Fuera de jornada')).toBeInTheDocument();
  expect(await screen.findByText('No hay movimientos registrados para este día.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled();
  expect(screen.getByRole('link', { name: 'Cambiar contraseña' })).toHaveAttribute('href', '/account/password');
  fireEvent.click(screen.getByRole('link', { name: 'Historial' }));
  expect(await screen.findByRole('heading', { name: 'Historial de asistencia' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/employee/history');
  expect(screen.getByRole('combobox', { name: 'Tipo de movimiento' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: '2030-01-01' } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: '2030-01-31' } });
  expect(screen.getByLabelText('Fecha final')).toHaveAttribute('min', '2030-01-01');
  expect(screen.getByLabelText('Fecha inicial')).toHaveAttribute('max', '2030-01-31');
  expect(screen.getByRole('status')).toHaveTextContent('Aún no es posible consultar movimientos');
  expect(fetchSpy).not.toHaveBeenCalled();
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
  expect(await screen.findByRole('heading', { name: 'Tu estado actual es' })).toBeInTheDocument();
});

it('permite reintentar logout sin perder la sesión ni revelar errores internos', async () => {
  vi.mocked(logout).mockRejectedValueOnce(new Error('private error'));
  renderApp('/employee');
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cerrar sesión');
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
  expect(logout).toHaveBeenLastCalledWith(session.csrfToken);
});

it('redirige después de iniciar sesión', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue(null);
  vi.mocked(login).mockResolvedValue(session);
  renderApp('/login');
  fireEvent.change(await screen.findByLabelText('Usuario'), { target: { value: 'employee.test' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'password-prueba-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));
  expect(await screen.findByRole('heading', { name: 'Tu estado actual es' })).toBeInTheDocument();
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
  vi.mocked(getOwnAttendanceState).mockResolvedValue({ ...attendanceExamples.state, operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN', 'CHECK_OUT'] });
  vi.mocked(getOwnDayHistory).mockResolvedValue(attendanceHistoryDetailSchema.parse({ original: null, interventions: [], effective: {
    employeeId: attendanceExamples.state.employeeId, workDate: attendanceExamples.state.workDate, originalDayId: null, disposition: 'ATTENDANCE', status: 'OPEN', revision: 1, justification: null, latestInterventionId: null,
    movements: [{ id: '00000000-0000-4000-8000-000000000501', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T18:00:00.000Z', reason: 'Asunto personal', classification: null, origin: 'ADMINISTRATIVE', originalMovementId: null, lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null }],
  } }));
  renderApp('/employee');
  expect(await screen.findByText('Fuera con permiso')).toBeInTheDocument();
  expect(await screen.findByText('Asunto personal')).toBeInTheDocument();
  expect(screen.getByText('Registro administrativo')).toBeInTheDocument();
  expect(screen.getByText('18:00 UTC')).toBeInTheDocument();
  expect(screen.getByText(/Jornada abierta/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  expect(getOwnAttendanceState).toHaveBeenCalledTimes(2);
  expect(getOwnDayHistory).toHaveBeenCalledTimes(2);
});
