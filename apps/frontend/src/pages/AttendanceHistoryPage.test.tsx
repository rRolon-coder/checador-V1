import { attendanceHistoryDetailSchema, authenticatedSessionSchema, type Role } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';

import { getAttendanceHistory, getAttendanceTimezone } from '../api/attendanceHistory';
import { listEmployees } from '../api/employees';
vi.mock('../api/attendanceHistory', () => ({ getAttendanceHistory: vi.fn(), getAttendanceTimezone: vi.fn() }));
vi.mock('../api/employees', () => ({ listEmployees: vi.fn() }));
beforeEach(() => {
  vi.mocked(getAttendanceHistory).mockResolvedValue({ items: [], details: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(getAttendanceTimezone).mockResolvedValue('America/Mexico_City');
  vi.mocked(listEmployees).mockResolvedValue([]);
});
function renderHistory(role: Role) {
  window.history.replaceState({}, '', '/admin/attendance');
  const session = authenticatedSessionSchema.parse({ user: {
    id: '00000000-0000-4000-8000-000000000001', username: 'testadmin', displayName: 'Prueba',
    enabled: true, mustChangePassword: false, roles: [role],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64) });
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(session)));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
  return fetchMock;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

it('consulta jornadas reales, conserva columnas y limpia fechas', async () => {
  const fetchMock = renderHistory('ADMIN');
  expect(await screen.findByRole('heading', { name: 'Historial de asistencia' })).toBeInTheDocument();
  const table = screen.getByRole('table', { name: 'Registros de asistencia' });
  expect(within(table).getAllByRole('columnheader')).toHaveLength(7);
  expect(within(table).getAllByRole('row')).toHaveLength(1);
  expect(await screen.findByText('No se encontraron registros de asistencia')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Trabajador' })).toBeEnabled();
  expect(screen.getByRole('combobox', { name: 'Tipo de movimiento' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Aplicar filtros' })).toBeEnabled();
  expect(screen.queryByRole('navigation', { name: 'Paginación de jornadas' })).not.toBeInTheDocument();
  const start = screen.getByLabelText('Fecha inicial');
  const end = screen.getByLabelText('Fecha final');
  fireEvent.change(start, { target: { value: '2030-01-01' } });
  fireEvent.change(end, { target: { value: '2030-01-31' } });
  expect(start).toHaveValue('2030-01-01');
  expect(end).toHaveAttribute('min', '2030-01-01');
  fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
  expect(start).toHaveValue('');
  expect(end).toHaveValue('');
  expect(screen.getByRole('link', { name: 'Historial de asistencia', hidden: true })).toHaveAttribute('href', '/admin/attendance');
  expect(fetchMock.mock.calls.every(([url]) => url === '/api/auth/me')).toBe(true);
});

it.each<Role>(['EMPLOYEE', 'AUDITOR'])('restringe el historial administrativo para %s', async (role) => {
  renderHistory(role);
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('no presenta errores como ausencia de registros y permite reintentar', async () => {
  vi.mocked(getAttendanceHistory).mockRejectedValueOnce(new Error('Error de consulta'));
  renderHistory('ADMIN');
  expect(await screen.findByText(/No fue posible cargar el historial completo/)).toBeInTheDocument();
  expect(screen.queryByText('No se encontraron registros de asistencia')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
  expect(await screen.findByText('No se encontraron registros de asistencia')).toBeInTheDocument();
});

it('presenta procedencia, hora local e invalidación sin inventar plataforma', async () => {
  const employeeId = '00000000-0000-4000-8000-000000000101';
  vi.mocked(getAttendanceHistory).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 11, details: [attendanceHistoryDetailSchema.parse({ original: null, interventions: [], effective: {
    employeeId, workDate: '2030-01-15', originalDayId: null, disposition: 'ATTENDANCE', status: 'COMPLETED', revision: 1, justification: null, latestInterventionId: null,
    movements: [{ id: '00000000-0000-4000-8000-000000000501', type: 'CHECK_OUT', effectiveAt: '2030-01-16T00:00:00.000Z', reason: 'Salida reconocida', classification: null, origin: 'ADMINISTRATIVE', originalMovementId: null, lastInterventionId: null, includedInEffective: false, justification: null, originalEvidence: null }],
  } })] });
  renderHistory('ADMIN');
  expect(await screen.findByText('Administrativa')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: /Salida definitiva/ })).toBeInTheDocument();
  expect(screen.getByText('Invalidado')).toBeInTheDocument();
  expect(screen.getByText(/15 ene 2030/)).toBeInTheDocument();
  expect(screen.queryByText('MOBILE')).not.toBeInTheDocument();
  expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByText(/Página 2 de 2/)).toBeInTheDocument();
  expect(getAttendanceHistory).toHaveBeenLastCalledWith({ page: 2, pageSize: 10 });
});
