import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { authenticatedSessionSchema, webReceiptSchema, type Role } from '@checador/contracts';
import type * as AttendanceApi from '../../api/employeeAttendance';
import type * as Auth from '../../auth/AuthContext';
import type * as Geolocation from '../../api/employeeGeolocation';
import { ApiClientError } from '../../api/client';
import { EmployeeGeolocationError } from '../../api/employeeGeolocation';
import { useAuth } from '../../auth/AuthContext';
import { createWebMovementAttempt, registerOwnMovement } from '../../api/employeeAttendance';
import { employeeAttendanceError, useRegisterEmployeeMovement } from './useEmployeeAttendance';

vi.mock('../../auth/AuthContext', async importOriginal => ({ ...await importOriginal<typeof Auth>(), useAuth: vi.fn() }));
vi.mock('../../api/employeeGeolocation', async importOriginal => ({ ...await importOriginal<typeof Geolocation>(), getCurrentEmployeeLocation: vi.fn() }));
vi.mock('../../api/employeeAttendance', async importOriginal => ({
  ...await importOriginal<typeof AttendanceApi>(),
  createWebMovementAttempt: vi.fn(),
  getPersonalAttendanceState: vi.fn(),
  registerOwnMovement: vi.fn(),
}));

const session = authenticatedSessionSchema.parse({ user: {
  id: '00000000-0000-4000-8000-000000000001', username: 'employee.test', displayName: 'Trabajador', enabled: true,
  mustChangePassword: false, roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
}, csrfToken: 'a'.repeat(64) });
const receipt = webReceiptSchema.parse({
  movement: { id: '00000000-0000-4000-8000-000000000501', type: 'CHECK_IN', effectiveAt: '2030-01-15T15:00:00.000Z', classification: null, zoneName: 'Oficina' },
  operationalState: 'WORKING', availableMovements: ['CHECK_OUT'],
});

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const activeAuthContext = {
  session,
  isLoading: false,
  expired: false,
  setSession: vi.fn(),
  clearExpired: vi.fn(),
  hasRole: (role: Role) => session.user.roles.includes(role),
} satisfies ReturnType<typeof useAuth>;

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  vi.mocked(useAuth).mockReturnValue(activeAuthContext);
  vi.mocked(createWebMovementAttempt).mockReturnValue({
    idempotencyKey: '00000000-0000-4000-8000-000000000999',
    input: { type: 'CHECK_IN', location: { latitude: 19, longitude: -103, accuracyMeters: 8 } },
  });
  vi.mocked(registerOwnMovement).mockResolvedValue(receipt);
});

afterEach(() => {
  queryClient.clear();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('registra el movimiento con la sesión, la ubicación y la clave de idempotencia del intento', async () => {
  const location = { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 7 };
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValue(location);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getLocation).toHaveBeenCalledTimes(1);
  expect(createWebMovementAttempt).toHaveBeenCalledWith('CHECK_IN', location, undefined);
  expect(registerOwnMovement).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: '00000000-0000-4000-8000-000000000999' }), session.csrfToken);
});

it('no envía el movimiento si falla la geolocalización', async () => {
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation
    .mockRejectedValueOnce(new EmployeeGeolocationError('TIMEOUT', 'No se pudo obtener la ubicación a tiempo. Intenta nuevamente.'))
    .mockResolvedValueOnce({ latitude: 19, longitude: -103, accuracyMeters: 8 });
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(registerOwnMovement).not.toHaveBeenCalled();
  expect(result.current.error).toBeInstanceOf(EmployeeGeolocationError);
  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getLocation).toHaveBeenCalledTimes(2);
  expect(registerOwnMovement).toHaveBeenCalledTimes(1);
});

it('evita dos solicitudes simultáneas para un mismo control de asistencia', async () => {
  let resolveLocation: ((value: { latitude: number; longitude: number; accuracyMeters: number }) => void) | undefined;
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockReturnValue(new Promise(resolve => { resolveLocation = value => resolve(value); }));
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => {
    result.current.mutate({ type: 'CHECK_IN' });
    result.current.mutate({ type: 'CHECK_IN' });
  });
  await waitFor(() => expect(getLocation).toHaveBeenCalledTimes(1));
  expect(registerOwnMovement).not.toHaveBeenCalled();
  resolveLocation?.({ latitude: 19, longitude: -103, accuracyMeters: 8 });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(registerOwnMovement).toHaveBeenCalledTimes(1);
  getLocation.mockResolvedValue({ latitude: 19, longitude: -103, accuracyMeters: 8 });
  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(registerOwnMovement).toHaveBeenCalledTimes(2));
});

it('propaga el rechazo del backend sin mostrar éxito y conserva el intento para que la UI decida el reintento', async () => {
  const error = new ApiClientError(409, { requestId: 'test', code: 'IDEMPOTENCY_CONFLICT', message: 'No coincide' });
  vi.mocked(registerOwnMovement).mockRejectedValue(error);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(result.current.error).toBe(error);
  expect(employeeAttendanceError(error)).toBe('La solicitud de asistencia no coincide con el intento original. No se reintentó automáticamente.');
});

it('permite reintentar explícitamente el mismo intento sin cambiar su clave ni su cuerpo', async () => {
  const error = new ApiClientError(503, { requestId: 'test', code: 'UNEXPECTED_RESPONSE', message: 'Temporal' });
  const attempt = { idempotencyKey: '00000000-0000-4000-8000-000000000999', input: { type: 'CHECK_IN' as const, location: { latitude: 19, longitude: -103, accuracyMeters: 8 } } };
  vi.mocked(registerOwnMovement).mockRejectedValueOnce(error).mockResolvedValueOnce(receipt);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ attempt }));
  await waitFor(() => expect(result.current.isError).toBe(true));
  act(() => result.current.mutate({ attempt }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(registerOwnMovement).toHaveBeenNthCalledWith(1, attempt, session.csrfToken);
  expect(registerOwnMovement).toHaveBeenNthCalledWith(2, attempt, session.csrfToken);
  expect(createWebMovementAttempt).not.toHaveBeenCalled();
});

it('invalida las consultas privadas relacionadas después de una confirmación', async () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });
  act(() => result.current.mutate({ type: 'CHECK_IN' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const invalidatedKeys = invalidate.mock.calls.map(call => {
    const filter = call[0];
    if (filter === undefined || filter.queryKey === undefined) throw new Error('La invalidación debe especificar una queryKey.');
    return filter.queryKey;
  });
  expect(invalidatedKeys).toEqual([
    ['employee-attendance'], ['employee-overtime'], ['employee-day'], ['attendance'],
  ]);
});

it.each([
  ['OUTSIDE_AUTHORIZED_ZONE', 'Tu ubicación está fuera de una zona autorizada.'],
  ['ATTENDANCE_ZONE_MISMATCH', 'Tu ubicación ya no corresponde a la zona de esta jornada.'],
  ['WORK_SCHEDULE_NOT_APPLICABLE', 'No hay un horario laboral aplicable para este momento.'],
  ['EMPLOYEE_NOT_ACTIVE', 'El trabajador no está activo para iniciar este movimiento.'],
  ['ATTENDANCE_CUTOFF_REACHED', 'La jornada ya alcanzó su límite de cierre.'],
  ['ATTENDANCE_CONFIGURATION_CONFLICT', 'La configuración laboral cambió. Actualiza tu estado antes de intentarlo de nuevo.'],
  ['ATTENDANCE_CHRONOLOGY_CONFLICT', 'El movimiento no puede ser anterior al último movimiento aceptado.'],
  ['RATE_LIMITED', 'Espera un minuto antes de volver a intentar.'],
])('presenta el mensaje de negocio definido para %s', (code, message) => {
  const error = new ApiClientError(409, { requestId: 'test', code, message: 'detalle interno' });
  expect(employeeAttendanceError(error)).toBe(message);
});
