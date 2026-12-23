import { attendanceDayDetailSchema, attendanceHistoryDetailSchema, authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceCorrectionModal } from './AttendanceCorrectionModal';
import { useAuth } from '../../auth/AuthContext';
import { completeAttendance, correctAttendance, getAttendanceDetail, invalidateAttendance, justifyAttendance, revokeJustification } from '../../api/corrections';
import { getAttendanceTimezone } from '../../api/attendanceHistory';
import { ApiClientError } from '../../api/client';

vi.mock('../../auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../api/corrections', () => ({
  completeAttendance: vi.fn(), correctAttendance: vi.fn(), getAttendanceDetail: vi.fn(),
  invalidateAttendance: vi.fn(), justifyAttendance: vi.fn(), revokeJustification: vi.fn(),
}));
vi.mock('../../api/attendanceHistory', () => ({ getAttendanceTimezone: vi.fn() }));

const employeeId = '00000000-0000-4000-8000-000000000101';
const movementId = '00000000-0000-4000-8000-000000000501';
const justificationId = '00000000-0000-4000-8000-000000000601';
const csrfToken = 'a'.repeat(64);
const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000001', username: 'admin.prueba', displayName: 'Administración',
    enabled: true, mustChangePassword: false, roles: ['ADMIN'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken,
});
const originalDay = attendanceDayDetailSchema.parse({
  id: '00000000-0000-4000-8000-000000000401', employeeId, workDate: '2030-01-15', status: 'COMPLETED',
  operationalState: 'WORKING', zoneId: '00000000-0000-4000-8000-000000000301',
  scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-16T00:00:00.000Z',
  cutoffAt: '2030-01-16T02:00:00.000Z', openedAt: '2030-01-15T14:58:00.000Z', closedAt: '2030-01-16T00:00:00.000Z',
  movements: [{
    id: movementId, dayId: '00000000-0000-4000-8000-000000000401', type: 'CHECK_IN',
    effectiveAt: '2030-01-15T15:00:00.000Z', receivedAt: '2030-01-15T15:00:01.000Z', recordedAt: '2030-01-15T15:00:01.000Z',
    reason: null, latitude: '19.432608', longitude: '-99.133209', distanceMeters: '12.50',
    zoneId: '00000000-0000-4000-8000-000000000301', zoneVersionId: '00000000-0000-4000-8000-000000000302', classification: 'ON_TIME',
  }],
});
const detail = attendanceHistoryDetailSchema.parse({
  original: originalDay,
  effective: {
    employeeId, workDate: '2030-01-15', originalDayId: '00000000-0000-4000-8000-000000000401',
    disposition: 'ATTENDANCE', status: 'COMPLETED', revision: 7, justification: null, latestInterventionId: null,
    movements: [{
      id: movementId, type: 'CHECK_IN', effectiveAt: '2030-01-15T15:00:00.000Z', reason: null,
      classification: null, origin: 'ORDINARY', originalMovementId: null, lastInterventionId: null,
      includedInEffective: true, justification: null, originalEvidence: null,
    }],
  },
  incidents: [{ type: 'MISSING_CHECK_OUT', movementId: null, status: 'JUSTIFIED', justificationId }],
  interventions: [{
    id: '00000000-0000-4000-8000-000000000701', eventId: '00000000-0000-4000-8000-000000000702',
    action: 'JUSTIFY', scope: 'DAY', employeeId, workDate: '2030-01-15', attendanceDayId: null,
    targetMovementId: null, reason: 'Incidencia documentada', actorUserId: '00000000-0000-4000-8000-000000000001',
    recordedAt: '2030-01-15T18:00:00.000Z', revision: 7, data: {},
  }],
});

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } });
  vi.mocked(useAuth).mockReturnValue({ session, isLoading: false, expired: false, clearExpired: vi.fn(), hasRole: () => true, setSession: vi.fn() });
  vi.mocked(getAttendanceDetail).mockResolvedValue(detail);
  vi.mocked(getAttendanceTimezone).mockResolvedValue('America/Mexico_City');
  vi.mocked(justifyAttendance).mockResolvedValue(detail);
  vi.mocked(completeAttendance).mockResolvedValue(detail);
  vi.mocked(correctAttendance).mockResolvedValue(detail);
  vi.mocked(invalidateAttendance).mockResolvedValue(detail);
  vi.mocked(revokeJustification).mockResolvedValue(detail);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

function renderModal() {
  const onClose = vi.fn();
  const onCompleted = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidateQueries = vi.spyOn(client, 'invalidateQueries');
  render(<QueryClientProvider client={client}><AttendanceCorrectionModal employees={[{ id: employeeId, fullName: 'Ana Pérez', employeeNumber: 'EMP-001' }]} initialEmployeeId={employeeId} initialDate="2030-01-15" onClose={onClose} onCompleted={onCompleted} /></QueryClientProvider>);
  return { onClose, onCompleted, invalidateQueries };
}

async function confirmIntervention() {
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar intervención' }));
  const confirmation = await screen.findByRole('dialog', { name: 'Confirmar intervención' });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Confirmar intervención' }));
}

describe('AttendanceCorrectionModal', () => {
  it('presenta registros originales y efectivos y justifica usando la revisión vigente', async () => {
    const { onCompleted, invalidateQueries } = renderModal();
    expect(await screen.findByText(/Revisión efectiva actual: 7/)).toBeInTheDocument();
    expect(screen.getByText('Registro original')).toBeInTheDocument();
    expect(screen.getByText('Registro efectivo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Justificar' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'Se acredita la incidencia' } });
    await confirmIntervention();

    await waitFor(() => expect(justifyAttendance).toHaveBeenCalledTimes(1));
    expect(vi.mocked(justifyAttendance).mock.calls[0]?.[0]).toEqual({ employeeId, workDate: '2030-01-15', reason: 'Se acredita la incidencia', expectedRevision: 7, scope: 'DAY' });
    expect(vi.mocked(justifyAttendance).mock.calls[0]?.[1]).toBe(csrfToken);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['admin-attendance'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['admin-reports'] });
  });

  it('corrige el movimiento seleccionado sin sobrescribir su evidencia original', async () => {
    renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
    const movementSelect = screen.getByRole('combobox', { name: 'Movimiento' });
    fireEvent.click(movementSelect);
    fireEvent.click(await screen.findByRole('option', { name: /Entrada/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'Corrección autorizada' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Nuevo motivo (opcional)' }), { target: { value: 'Entrada corregida' } });
    await confirmIntervention();

    await waitFor(() => expect(correctAttendance).toHaveBeenCalledTimes(1));
    expect(vi.mocked(correctAttendance).mock.calls[0]?.[0]).toEqual({ employeeId, workDate: '2030-01-15', reason: 'Corrección autorizada', expectedRevision: 7, movementId, changes: { reason: 'Entrada corregida' } });
    expect(screen.getByText('Registro original')).toBeInTheDocument();
  });

  it('revoca una justificación mediante su identificador y no la elimina silenciosamente', async () => {
    renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Justificación' }));
    fireEvent.click(await screen.findByRole('option', { name: 'MISSING_CHECK_OUT' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'La justificación ya no corresponde' } });
    await confirmIntervention();

    await waitFor(() => expect(revokeJustification).toHaveBeenCalledTimes(1));
    expect(vi.mocked(revokeJustification).mock.calls[0]?.[0]).toEqual({ employeeId, workDate: '2030-01-15', reason: 'La justificación ya no corresponde', expectedRevision: 7, justificationId });
    expect(vi.mocked(revokeJustification).mock.calls[0]?.[1]).toBe(csrfToken);
  });

  it('conserva el motivo y muestra el conflicto de revisión sin confirmar el cambio', async () => {
    const conflict = new ApiClientError(409, { code: 'ATTENDANCE_INTERVENTION_REVISION_CONFLICT', message: 'La revisión cambió.', requestId: 'request-1' });
    vi.mocked(justifyAttendance).mockRejectedValueOnce(conflict);
    renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Justificar' }));
    const reason = screen.getByRole('textbox', { name: 'Motivo de la intervención' });
    fireEvent.change(reason, { target: { value: 'Motivo conservado para revisar' } });
    await confirmIntervention();

    expect(await screen.findByText(/El historial cambió mientras se editaba/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Motivo de la intervención' })).toHaveValue('Motivo conservado para revisar');
    expect(justifyAttendance).toHaveBeenCalledTimes(1);
  });

  it('permite cancelar sin enviar una intervención', async () => {
    const { onClose } = renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Regresar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(justifyAttendance).not.toHaveBeenCalled();
    expect(completeAttendance).not.toHaveBeenCalled();
    expect(correctAttendance).not.toHaveBeenCalled();
    expect(invalidateAttendance).not.toHaveBeenCalled();
  });

  it('completa un movimiento con fecha y hora, revisión y motivo administrativos', async () => {
    const { onCompleted } = renderModal();
    const localDateTime = '2030-01-15T18:30';
    const expectedEffectiveAt = new Date(localDateTime).toISOString();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Completar' }));
    fireEvent.change(screen.getByLabelText('Fecha y hora efectiva'), { target: { value: localDateTime } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'Se completó el movimiento omitido' } });
    await confirmIntervention();

    await waitFor(() => expect(completeAttendance).toHaveBeenCalledTimes(1));
    expect(vi.mocked(completeAttendance).mock.calls[0]?.[0]).toEqual({
      employeeId, workDate: '2030-01-15', reason: 'Se completó el movimiento omitido', expectedRevision: 7,
      scope: 'DAY', movements: [{ type: 'CHECK_OUT', effectiveAt: expectedEffectiveAt, reason: null }],
    });
    expect(vi.mocked(completeAttendance).mock.calls[0]?.[1]).toBe(csrfToken);
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it('invalida la jornada sin eliminar su evidencia original', async () => {
    renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Invalidar' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'Registro no válido para la proyección' } });
    await confirmIntervention();

    await waitFor(() => expect(invalidateAttendance).toHaveBeenCalledTimes(1));
    expect(vi.mocked(invalidateAttendance).mock.calls[0]?.[0]).toEqual({
      employeeId, workDate: '2030-01-15', reason: 'Registro no válido para la proyección', expectedRevision: 7, scope: 'DAY',
    });
    expect(vi.mocked(invalidateAttendance).mock.calls[0]?.[1]).toBe(csrfToken);
    expect(screen.getByText('Registro original')).toBeInTheDocument();
    expect(screen.getByText('Registro efectivo')).toBeInTheDocument();
  });

  it('bloquea un segundo envío mientras la primera intervención sigue pendiente', async () => {
    let resolveIntervention: ((value: typeof detail) => void) | undefined;
    vi.mocked(justifyAttendance).mockImplementation(() => new Promise(resolve => { resolveIntervention = resolve; }));
    const { onCompleted } = renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Justificar' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: 'Una sola intervención en curso' } });
    await confirmIntervention();

    await waitFor(() => expect(justifyAttendance).toHaveBeenCalledTimes(1));
    const processingButton = screen.getByRole('button', { name: 'Consultando…' });
    expect(processingButton).toBeDisabled();
    fireEvent.click(processingButton);
    expect(justifyAttendance).toHaveBeenCalledTimes(1);

    resolveIntervention?.(detail);
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('conserva los datos del formulario ante un error de red y no confirma éxito', async () => {
    vi.mocked(invalidateAttendance).mockRejectedValueOnce(new Error('Conexión perdida'));
    renderModal();
    await screen.findByText(/Revisión efectiva actual: 7/);
    fireEvent.click(screen.getByRole('button', { name: 'Invalidar' }));
    const reason = 'Se reintentará después de recuperar la conexión';
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo de la intervención' }), { target: { value: reason } });
    await confirmIntervention();

    expect(await screen.findByText(/No fue posible confirmar la intervención/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Motivo de la intervención' })).toHaveValue(reason);
    expect(screen.queryByText('Intervención confirmada')).not.toBeInTheDocument();
  });
});
