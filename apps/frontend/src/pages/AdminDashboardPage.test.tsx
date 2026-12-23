import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authenticatedSessionSchema, calendarDaySchema, reportExamples, type Role } from '@checador/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

import { getUserAttendance } from '../api/userAttendance';
import { getOwnAttendanceState, getOwnDayHistory, getOwnOvertime } from '../api/employeeAttendance';
vi.mock('../api/employeeAttendance', () => ({ getOwnAttendanceState: vi.fn(), getOwnDayHistory: vi.fn(), getOwnOvertime: vi.fn() }));
import { getDashboardDetails, getDashboardStatistics } from '../api/adminDashboard';
import { getPushConfig } from '../api/push';
vi.mock('../api/userAttendance', () => ({ getUserAttendance: vi.fn(), userAttendanceQueryKey: ['users', 'attendance'] }));
vi.mock('../api/adminDashboard', () => ({ getDashboardDetails: vi.fn(), getDashboardStatistics: vi.fn() }));
vi.mock('../api/push', () => ({ getPushConfig: vi.fn().mockResolvedValue({ enabled: false, publicKey: null }), getPushDevices: vi.fn().mockResolvedValue([]), registerPushSubscription: vi.fn(), deletePushDevice: vi.fn(), removeLocalPushSubscription: vi.fn().mockResolvedValue(undefined), base64UrlToBytes: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPushConfig).mockResolvedValue({ enabled: false, publicKey: null });
  vi.mocked(getOwnAttendanceState).mockResolvedValue({ employeeId: '00000000-0000-4000-8000-000000000101', workDate: '2030-01-15', dayId: null, dayStatus: null, operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'], meal: { scheduled: false }, serverTime: '2030-01-15T18:00:00.000Z', scheduledStartAt: null, scheduledEndAt: null, nextStateChangeAt: null, employeeStatus: 'ACTIVE', restriction: null, overtime: { status: 'NOT_STARTED' } } as never);
  vi.mocked(getOwnDayHistory).mockResolvedValue(null);
  vi.mocked(getOwnOvertime).mockResolvedValue({ status: 'NOT_STARTED' } as never);
  vi.mocked(getUserAttendance).mockResolvedValue({ items: [calendarDaySchema.parse(reportExamples.calendar)], localDate: '2030-01-15', timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z' });
  vi.mocked(getDashboardDetails).mockResolvedValue({});
  vi.mocked(getDashboardStatistics).mockRejectedValue(new Error('Estadísticas no disponibles'));
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

function renderSession(roles: Role[]) {
  // Test-only session fixture validated against the public contract.
  const session = authenticatedSessionSchema.parse({
    user: {
      id: '00000000-0000-4000-8000-000000000001', username: 'testuser',
      displayName: 'Persona de prueba', enabled: true, mustChangePassword: false,
      roles, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
    },
    csrfToken: 'a'.repeat(64),
  });
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((path) => {
    if (path === '/api/auth/logout') return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(new Response(JSON.stringify(session), { headers: { 'Content-Type': 'application/json' } }));
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
  return fetchMock;
}

describe('Dashboard ADMIN', () => {
  it('filtra el conjunto completo sin confundir activo con en jornada', async () => {
    const fetchMock = renderSession(['ADMIN']);
    expect(await screen.findByRole('heading', { name: 'Estado actual de personal' })).toBeInTheDocument();
    const active = await screen.findByRole('button', { name: 'Activos: 1' });
    const working = screen.getByRole('button', { name: 'En jornada: 0' });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(working);
    expect(active).toHaveAttribute('aria-pressed', 'false');
    expect(working).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(working);
    expect(working).toHaveAttribute('aria-pressed', 'false');
    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fuera de jornada: 1' })).toBeInTheDocument();
    expect(await screen.findByText(/No fue posible consultar el resumen/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled();
    expect(fetchMock.mock.calls.every(([path]) => path === '/api/auth/me')).toBe(true);
  });

  it('agrupa comida y permiso en el contador oficial de salida temporal', async () => {
    vi.mocked(getUserAttendance).mockResolvedValueOnce({
      items: [calendarDaySchema.parse(reportExamples.calendar)],
      operational: { ...reportExamples.operational, onPermission: 1, onMeal: 2 },
      localDate: '2030-01-15', timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z',
    });
    renderSession(['ADMIN']);
    expect(await screen.findByRole('button', { name: 'Salida temporal: 3' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /En comida/ })).not.toBeInTheDocument();
  });

  it.each<Role>(['EMPLOYEE'])('redirige %s a su vista propia', async (role) => {
    renderSession([role]);
    expect(await screen.findByRole('heading', { name: 'Registra tu entrada' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Estado actual de personal' })).not.toBeInTheDocument();
  });

  it('conserva logout con CSRF y vuelve al login', async () => {
    const fetchMock = renderSession(['ADMIN', 'EMPLOYEE']);
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({
      method: 'POST', credentials: 'same-origin',
      headers: expect.objectContaining({ 'x-csrf-token': 'a'.repeat(64) }) as unknown,
    }));
  });
});

it('distingue cero real de estadísticas desconocidas y actualiza la consulta compartida', async () => {
  vi.mocked(getDashboardStatistics).mockResolvedValue({
    from: '2030-01-15', to: '2030-01-15', view: 'ORIGINAL', timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z',
    days: { expected: 0, withRecord: 0, withoutRecord: 0, completed: 0, incomplete: 0, justified: 0 },
    entries: { onTime: 0, late: 0, ratioOnTime: { numerator: 0, denominator: 0, percentage: null } },
    exits: { early: 0, onTime: 0, afterSchedule: 0, ratioOnTime: { numerator: 0, denominator: 0, percentage: null } },
    temporaryExits: { total: 0, knownDurationCount: 0, knownDurationMinutes: 0 },
    dayDurations: { knownCount: 0, knownMinutes: 0, knownWithoutTemporaryCount: 0, knownWithoutTemporaryMinutes: 0 },
    interventions: { total: 0, JUSTIFY: 0, COMPLETE: 0, CORRECT: 0, INVALIDATE: 0 }, series: [],
  });
  renderSession(['ADMIN']);
  expect(await screen.findByText('Entradas registradas hoy')).toBeInTheDocument();
  expect(screen.getByText('Salidas definitivas hoy')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(getDashboardStatistics).toHaveBeenCalled());
});

it('navega entre las páginas de indicadores usando las categorías recibidas', async () => {
  vi.mocked(getDashboardStatistics).mockResolvedValue({
    from: '2030-01-15', to: '2030-01-15', view: 'ORIGINAL', timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z',
    days: { expected: 4, withRecord: 3, withoutRecord: 1, completed: 2, incomplete: 1, justified: 0 },
    entries: { onTime: 2, late: 1, ratioOnTime: { numerator: 2, denominator: 3, percentage: 66.7 } },
    exits: { early: 0, onTime: 2, afterSchedule: 1, ratioOnTime: { numerator: 2, denominator: 3, percentage: 66.7 } },
    temporaryExits: { total: 1, knownDurationCount: 1, knownDurationMinutes: 30 },
    dayDurations: { knownCount: 2, knownMinutes: 900, knownWithoutTemporaryCount: 2, knownWithoutTemporaryMinutes: 870 },
    interventions: { total: 0, JUSTIFY: 0, COMPLETE: 0, CORRECT: 0, INVALIDATE: 0 }, series: [],
  });
  renderSession(['ADMIN']);
  expect(await screen.findByRole('heading', { name: 'Estados laborales' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Siguientes indicadores' }));
  expect(await screen.findByRole('heading', { name: 'Jornadas y movimientos' })).toBeInTheDocument();
  const movementIndicators = screen.getByRole('region', { name: 'Jornadas y movimientos' });
  const completedMetric = within(movementIndicators).getByText('Completas');
  expect(completedMetric).toBeInTheDocument();
  expect(completedMetric.parentElement).toHaveTextContent('2');
  fireEvent.click(screen.getByRole('button', { name: 'Siguientes indicadores' }));
  expect(await screen.findByRole('heading', { name: 'Puntualidad y salidas' })).toBeInTheDocument();
  expect(screen.getByText('Entradas puntuales')).toBeInTheDocument();
});
