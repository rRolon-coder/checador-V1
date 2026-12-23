import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { authenticatedSessionSchema, webReceiptSchema, type AttendanceMovementType, type AttendanceOperationalState, type Role, type WebReceipt } from '@checador/contracts';
import type * as AttendanceApi from '../../api/employeeAttendance';
import type * as Auth from '../../auth/AuthContext';
import type * as Geolocation from '../../api/employeeGeolocation';
import { ApiClientError } from '../../api/client';
import { EmployeeGeolocationError } from '../../api/employeeGeolocation';
import { useAuth } from '../../auth/AuthContext';
import { createWebMovementAttempt, registerOwnMovement, type WebMovementAttempt } from '../../api/employeeAttendance';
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

it('registra una salida temporal con motivo, ubicación, CSRF e idempotencia', async () => {
  const location = { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 7 };
  const attempt = {
    idempotencyKey: '00000000-0000-4000-8000-000000001101',
    input: { type: 'TEMPORARY_EXIT' as const, reason: 'Asunto personal', location },
  } satisfies WebMovementAttempt;
  const exitReceipt = webReceiptSchema.parse({
    movement: { id: '00000000-0000-4000-8000-000000001102', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T18:00:00.000Z', classification: null, zoneName: 'Oficina' },
    operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN', 'CHECK_OUT'],
  });
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValue(location);
  vi.mocked(createWebMovementAttempt).mockReturnValue(attempt);
  vi.mocked(registerOwnMovement).mockResolvedValue(exitReceipt);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'TEMPORARY_EXIT', reason: 'Asunto personal' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(createWebMovementAttempt).toHaveBeenCalledWith('TEMPORARY_EXIT', location, 'Asunto personal');
  expect(registerOwnMovement).toHaveBeenCalledWith(attempt, session.csrfToken);
  expect(result.current.data?.operationalState).toBe('ON_PERMISSION');
  expect(result.current.data?.availableMovements).toEqual(['TEMPORARY_RETURN', 'CHECK_OUT']);
});

it('registra OVERTIME_START con la ubicación actual, CSRF e idempotencia', async () => {
  const location = { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 5 };
  const attempt = { idempotencyKey: '00000000-0000-4000-8000-000000001116', input: { type: 'OVERTIME_START' as const, location } } satisfies WebMovementAttempt;
  const overtimeReceipt = webReceiptSchema.parse({
    movement: { id: '00000000-0000-4000-8000-000000001117', type: 'OVERTIME_START', effectiveAt: '2030-01-15T23:00:00.000Z', classification: null, zoneName: 'Oficina' },
    operationalState: 'WORKING', availableMovements: ['CHECK_OUT'],
  });
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValue(location);
  vi.mocked(createWebMovementAttempt).mockReturnValue(attempt);
  vi.mocked(registerOwnMovement).mockResolvedValue(overtimeReceipt);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'OVERTIME_START' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getLocation).toHaveBeenCalledTimes(1);
  expect(createWebMovementAttempt).toHaveBeenCalledWith('OVERTIME_START', location, undefined);
  expect(registerOwnMovement).toHaveBeenCalledWith(attempt, session.csrfToken);
  expect(result.current.data?.movement.type).toBe('OVERTIME_START');
  expect(result.current.data?.availableMovements).toEqual(['CHECK_OUT']);
});

it('finaliza el periodo extraordinario mediante CHECK_OUT con una ubicación y clave nuevas', async () => {
  const location = { latitude: 19.4327, longitude: -99.1333, accuracyMeters: 6 };
  const attempt = { idempotencyKey: '00000000-0000-4000-8000-000000001118', input: { type: 'CHECK_OUT' as const, location } } satisfies WebMovementAttempt;
  const checkoutReceipt = webReceiptSchema.parse({
    movement: { id: '00000000-0000-4000-8000-000000001119', type: 'CHECK_OUT', effectiveAt: '2030-01-16T00:00:00.000Z', classification: 'AFTER_SCHEDULE', zoneName: 'Oficina' },
    operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'],
  });
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValue(location);
  vi.mocked(createWebMovementAttempt).mockReturnValue(attempt);
  vi.mocked(registerOwnMovement).mockResolvedValue(checkoutReceipt);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'CHECK_OUT' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getLocation).toHaveBeenCalledTimes(1);
  expect(createWebMovementAttempt).toHaveBeenCalledWith('CHECK_OUT', location, undefined);
  expect(registerOwnMovement).toHaveBeenCalledWith(attempt, session.csrfToken);
  expect(result.current.data?.operationalState).toBe('OUTSIDE');
  expect(result.current.data?.availableMovements).toEqual(['CHECK_IN']);
});

it.each([
  { type: 'TEMPORARY_RETURN', operationalState: 'WORKING', availableMovements: ['MEAL_START', 'CHECK_OUT'] },
  { type: 'MEAL_START', operationalState: 'ON_MEAL', availableMovements: ['MEAL_END', 'CHECK_OUT'] },
  { type: 'MEAL_END', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'CHECK_OUT'] },
] satisfies ReadonlyArray<{ type: AttendanceMovementType; operationalState: AttendanceOperationalState; availableMovements: AttendanceMovementType[] }>)('aplica la transición confirmada de %s sin inventar un motivo', async ({ type, operationalState, availableMovements }) => {
  const location = { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 6 };
  const attempt: WebMovementAttempt = { idempotencyKey: `00000000-0000-4000-8000-00000000110${type.length}`, input: { type, location } };
  const receiptForMovement = webReceiptSchema.parse({
    movement: { id: '00000000-0000-4000-8000-000000001103', type, effectiveAt: '2030-01-15T19:00:00.000Z', classification: null, zoneName: 'Oficina' },
    operationalState, availableMovements,
  });
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValue(location);
  vi.mocked(createWebMovementAttempt).mockReturnValue(attempt);
  vi.mocked(registerOwnMovement).mockResolvedValue(receiptForMovement);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getLocation).toHaveBeenCalledTimes(1);
  expect(createWebMovementAttempt).toHaveBeenCalledWith(type, location, undefined);
  expect(registerOwnMovement).toHaveBeenCalledWith(attempt, session.csrfToken);
  expect(result.current.data?.movement.type).toBe(type);
  expect(result.current.data?.operationalState).toBe(operationalState);
  expect(result.current.data?.availableMovements).toEqual(availableMovements);
});

it('usa una ubicación y una clave de idempotencia nuevas para una segunda salida y regreso', async () => {
  const firstLocation = { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 7 };
  const secondLocation = { latitude: 19.433, longitude: -99.134, accuracyMeters: 8 };
  const exitAttempt = { idempotencyKey: '00000000-0000-4000-8000-000000001104', input: { type: 'TEMPORARY_EXIT' as const, reason: 'Trámite', location: firstLocation } } satisfies WebMovementAttempt;
  const returnAttempt = { idempotencyKey: '00000000-0000-4000-8000-000000001105', input: { type: 'TEMPORARY_RETURN' as const, location: secondLocation } } satisfies WebMovementAttempt;
  const exitReceipt = webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001106', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T18:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN'] });
  const returnReceipt = webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001107', type: 'TEMPORARY_RETURN', effectiveAt: '2030-01-15T19:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'MEAL_START'] });
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  getLocation.mockResolvedValueOnce(firstLocation).mockResolvedValueOnce(secondLocation);
  vi.mocked(createWebMovementAttempt).mockReturnValueOnce(exitAttempt).mockReturnValueOnce(returnAttempt);
  vi.mocked(registerOwnMovement).mockResolvedValueOnce(exitReceipt).mockResolvedValueOnce(returnReceipt);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });

  act(() => result.current.mutate({ type: 'TEMPORARY_EXIT', reason: 'Trámite' }));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  act(() => result.current.mutate({ type: 'TEMPORARY_RETURN' }));
  await waitFor(() => expect(registerOwnMovement).toHaveBeenCalledTimes(2));
  expect(getLocation).toHaveBeenNthCalledWith(1);
  expect(getLocation).toHaveBeenNthCalledWith(2);
  expect(registerOwnMovement).toHaveBeenNthCalledWith(1, exitAttempt, session.csrfToken);
  expect(registerOwnMovement).toHaveBeenNthCalledWith(2, returnAttempt, session.csrfToken);
  expect(exitAttempt.idempotencyKey).not.toBe(returnAttempt.idempotencyKey);
  expect(result.current.data?.operationalState).toBe('WORKING');
});

it('permite dos ciclos completos de salida y regreso sin limitar artificialmente la jornada', async () => {
  const locations = [
    { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 7 },
    { latitude: 19.4327, longitude: -99.1333, accuracyMeters: 8 },
    { latitude: 19.4328, longitude: -99.1334, accuracyMeters: 6 },
    { latitude: 19.4329, longitude: -99.1335, accuracyMeters: 7 },
  ] as const;
  const attempts = [
    { idempotencyKey: '00000000-0000-4000-8000-000000001108', input: { type: 'TEMPORARY_EXIT' as const, reason: 'Primera salida', location: locations[0] } },
    { idempotencyKey: '00000000-0000-4000-8000-000000001109', input: { type: 'TEMPORARY_RETURN' as const, location: locations[1] } },
    { idempotencyKey: '00000000-0000-4000-8000-000000001110', input: { type: 'TEMPORARY_EXIT' as const, reason: 'Segunda salida', location: locations[2] } },
    { idempotencyKey: '00000000-0000-4000-8000-000000001111', input: { type: 'TEMPORARY_RETURN' as const, location: locations[3] } },
  ] as const satisfies readonly WebMovementAttempt[];
  const receipts: readonly [WebReceipt, WebReceipt, WebReceipt, WebReceipt] = [
    webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001112', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T18:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN'] }),
    webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001113', type: 'TEMPORARY_RETURN', effectiveAt: '2030-01-15T19:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'CHECK_OUT'] }),
    webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001114', type: 'TEMPORARY_EXIT', effectiveAt: '2030-01-15T20:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN'] }),
    webReceiptSchema.parse({ movement: { id: '00000000-0000-4000-8000-000000001115', type: 'TEMPORARY_RETURN', effectiveAt: '2030-01-15T21:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'MEAL_START', 'CHECK_OUT'] }),
  ];
  const getLocation = vi.mocked((await import('../../api/employeeGeolocation')).getCurrentEmployeeLocation);
  const registerMovementMock = vi.mocked(registerOwnMovement);
  getLocation.mockResolvedValueOnce(locations[0]).mockResolvedValueOnce(locations[1]).mockResolvedValueOnce(locations[2]).mockResolvedValueOnce(locations[3]);
  vi.mocked(createWebMovementAttempt).mockReturnValueOnce(attempts[0]).mockReturnValueOnce(attempts[1]).mockReturnValueOnce(attempts[2]).mockReturnValueOnce(attempts[3]);
  registerMovementMock.mockResolvedValueOnce(receipts[0]).mockResolvedValueOnce(receipts[1]).mockResolvedValueOnce(receipts[2]).mockResolvedValueOnce(receipts[3]);
  const { result } = renderHook(() => useRegisterEmployeeMovement(), { wrapper });
  const waitForSuccess = async (count: number) => {
    await waitFor(() => {
      expect(registerMovementMock).toHaveBeenCalledTimes(count);
      expect(result.current.isSuccess).toBe(true);
    });
  };

  act(() => result.current.mutate({ type: 'TEMPORARY_EXIT', reason: 'Primera salida' }));
  await waitForSuccess(1);
  expect(result.current.data?.operationalState).toBe('ON_PERMISSION');
  act(() => result.current.mutate({ type: 'TEMPORARY_RETURN' }));
  await waitForSuccess(2);
  expect(result.current.data?.operationalState).toBe('WORKING');
  act(() => result.current.mutate({ type: 'TEMPORARY_EXIT', reason: 'Segunda salida' }));
  await waitForSuccess(3);
  expect(result.current.data?.operationalState).toBe('ON_PERMISSION');
  act(() => result.current.mutate({ type: 'TEMPORARY_RETURN' }));
  await waitForSuccess(4);
  expect(result.current.data?.operationalState).toBe('WORKING');

  expect(getLocation).toHaveBeenCalledTimes(4);
  expect(new Set(attempts.map(attempt => attempt.idempotencyKey)).size).toBe(4);
  expect(registerMovementMock.mock.calls.map(call => call[0])).toEqual(attempts);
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
