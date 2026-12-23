import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { authorizationSchema, employeeExamples, employeeDetailSchema, overtimeBalanceSchema, publicUserSchema } from '@checador/contracts';
import { EmployeeInformation } from './EmployeeInformation';
import { createEmployee, listEmployees } from '../../api/employees';
import { getEmployee, getScheduleAssignments, linkEmployee, listSchedules, listZones, setEmployeeSchedule, updateEmployee } from '../../api/employeeManagement';
import { getEmployeeOvertime, getEmployeeOvertimeAuthorizationHistory, setEmployeeOvertimeAuthorization } from '../../api/overtime';
import { getOvertimeRate } from '../../api/settings';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'test-csrf' } }) }));
vi.mock('../../api/employees', () => ({ createEmployee: vi.fn(), listEmployees: vi.fn() }));
vi.mock('../../api/employeeManagement', () => ({ getEmployee: vi.fn(), getScheduleAssignments: vi.fn(), linkEmployee: vi.fn(), listSchedules: vi.fn(), listZones: vi.fn(), updateEmployee: vi.fn(), setEmployeePhone: vi.fn(), setEmployeeSchedule: vi.fn(), setEmployeeZone: vi.fn() }));
vi.mock('../../api/overtime', () => ({ getEmployeeOvertime: vi.fn(), getEmployeeOvertimeAuthorizationHistory: vi.fn(), setEmployeeOvertimeAuthorization: vi.fn() }));
vi.mock('../../api/settings', async importOriginal => ({ ...await importOriginal<typeof import('../../api/settings')>(), getOvertimeRate: vi.fn() }));
const user = publicUserSchema.parse({ id: '00000000-0000-4000-8000-000000000002', username: 'worker', displayName: 'Nombre de cuenta', roles: ['EMPLOYEE'], enabled: true, mustChangePassword: false, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z' });
const employee = employeeDetailSchema.parse({ ...employeeExamples.summary, userId: user.id, socialSecurityNumber: '01234567890', currentSchedule: null, authorizedZones: [] });
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><EmployeeInformation user={user} onBusy={vi.fn()} /></QueryClientProvider>);
}
beforeEach(() => {
  vi.mocked(listEmployees).mockResolvedValue([]);
  vi.mocked(getEmployee).mockResolvedValue(employee);
  vi.mocked(listSchedules).mockResolvedValue([]);
  vi.mocked(listZones).mockResolvedValue([]);
  vi.mocked(getScheduleAssignments).mockResolvedValue({ items: [] });
  vi.mocked(getEmployeeOvertime).mockResolvedValue(overtimeBalanceSchema.parse({ employeeId: employee.id, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20', dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0, availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null }));
  vi.mocked(getEmployeeOvertimeAuthorizationHistory).mockResolvedValue({ items: [] });
  vi.mocked(getOvertimeRate).mockResolvedValue(null);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('crea sólo el perfil con el UUID de la cuenta existente', async () => {
  vi.mocked(createEmployee).mockImplementation(() => { vi.mocked(listEmployees).mockResolvedValue([employee]); return Promise.resolve(employee); });
  mount();
  fireEvent.change(await screen.findByLabelText('Número de empleado'), { target: { value: 'EMP-NEW' } });
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Nombre laboral' } });
  fireEvent.change(screen.getByLabelText(/Fecha de contratación/), { target: { value: '2024-02-29' } });
  fireEvent.change(screen.getByLabelText(/Número de seguridad social/), { target: { value: '01234567890' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear perfil' }));
  await waitFor(() => expect(createEmployee).toHaveBeenCalledWith({ employeeNumber: 'EMP-NEW', fullName: 'Nombre laboral', userId: user.id, hireDate: '2024-02-29', socialSecurityNumber: '01234567890' }, 'test-csrf'));
  expect(await screen.findByText(/Perfil laboral creado y vinculado/)).toBeInTheDocument();
});

it('no duplica el perfil si un alta anterior ya se confirmó', async () => {
  mount();
  fireEvent.change(await screen.findByLabelText('Número de empleado'), { target: { value: 'EMP-NEW' } });
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Nombre laboral' } });
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  fireEvent.click(screen.getByRole('button', { name: 'Crear perfil' }));
  expect(await screen.findByText(/ya tiene un perfil vinculado/)).toBeInTheDocument();
  expect(createEmployee).not.toHaveBeenCalled();
});

it('revisa la elegibilidad antes de vincular y no sobrescribe una cuenta detectada', async () => {
  vi.mocked(listEmployees).mockResolvedValue([{ ...employee, userId: null }]);
  vi.mocked(getEmployee).mockResolvedValue({ ...employee, userId: '00000000-0000-4000-8000-000000000003' });
  mount();
  fireEvent.change(await screen.findByRole('combobox', { name: /Perfil sin cuenta/ }), { target: { value: employee.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Vincular perfil' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ya está vinculado a otra cuenta');
  expect(linkEmployee).not.toHaveBeenCalled();
});

it('edita fullName independientemente de displayName y conserva el perfil ante error', async () => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(updateEmployee).mockRejectedValue(new TypeError('network error'));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Editar identificación laboral' }));
  const nss = await screen.findByLabelText('NSS');
  expect(nss).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar NSS' }));
  expect(nss).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar NSS' }));
  expect(nss).toHaveAttribute('type', 'password');
  fireEvent.change(await screen.findByLabelText('Nombre completo'), { target: { value: 'Nombre laboral nuevo' } });
  fireEvent.change(screen.getByLabelText(/Fecha de contratación/), { target: { value: '2024-03-01' } });
  fireEvent.change(screen.getByLabelText('NSS'), { target: { value: '12345678901' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar identificación' }));
  await waitFor(() => expect(updateEmployee).toHaveBeenCalledWith(employee.id, { employeeNumber: employee.employeeNumber, fullName: 'Nombre laboral nuevo', hireDate: '2024-03-01', socialSecurityNumber: '12345678901' }, 'test-csrf'));
  expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('No se pudo confirmar');
  expect(screen.getByDisplayValue('Nombre laboral nuevo')).toBeInTheDocument();
});

it('guarda la asignación usando el UUID del trabajador y conserva el cambio programado', async () => {
  const scheduleId = '00000000-0000-4000-8000-000000000201';
  const assignmentId = '00000000-0000-4000-8000-000000000202';
  let persisted = false;
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(listSchedules).mockResolvedValue([{ id: scheduleId, createdAt: '2030-01-01T00:00:00.000Z', currentVersion: { id: '00000000-0000-4000-8000-000000000203', scheduleId, version: 1, name: 'Horario nuevo', enabled: true, effectiveFromDate: '2030-01-01', recordedAt: '2030-01-01T00:00:00.000Z', actorId: null, contentHash: 'a'.repeat(64), days: [{ weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '13:00', mealEndTime: '14:00' }] } }] as never);
  const assignment = { id: assignmentId, employeeId: employee.id, scheduleId, action: 'ASSIGN' as const, effectiveFromDate: '2030-01-02', recordedAt: '2030-01-01T00:00:00.000Z', actorId: user.id, contentHash: 'b'.repeat(64) };
  vi.mocked(getScheduleAssignments).mockImplementation(() => Promise.resolve({ items: persisted ? [assignment] : [] }));
  vi.mocked(setEmployeeSchedule).mockImplementation(async () => { persisted = true; return assignment; });
  mount();
  const select = await screen.findByRole('combobox', { name: /Horario laboral/ });
  fireEvent.click(select);
  fireEvent.click(await screen.findByRole('option', { name: 'Horario nuevo' }));
  expect(screen.getByText('13:00 – 14:00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar horario' }));
  await waitFor(() => expect(setEmployeeSchedule).toHaveBeenCalledWith(employee.id, scheduleId, 'test-csrf'));
  expect(await screen.findByText(/Programada desde 2030-01-02/)).toBeInTheDocument();
});

it('habilita horas extra usando el UUID del trabajador, CSRF y actualiza el estado confirmado', async () => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  const enabledBalance = overtimeBalanceSchema.parse({ employeeId: employee.id, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20', dailyLimitMinutes: 240, weeklyLimitMinutes: 480, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 480, availableTodayMinutes: 120, canStart: true, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null });
  vi.mocked(getEmployeeOvertime).mockResolvedValueOnce({ ...enabledBalance, authorized: false, weeklyLimitMinutes: null, weeklyRemainingMinutes: 0, canStart: false, availableTodayMinutes: 0 }).mockResolvedValue(enabledBalance);
  vi.mocked(setEmployeeOvertimeAuthorization).mockResolvedValue(authorizationSchema.parse({ id: '00000000-0000-4000-8000-000000000701', employeeId: employee.id, overtimeEnabled: true, effectiveFrom: '2030-01-15T00:00:00.000Z', actorId: user.id, version: 2 }));
  mount();
  expect(await screen.findByText('No autorizado')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Editar autorización de horas extra' }));
  fireEvent.click(screen.getByLabelText('Permitir realizar horas extra'));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar autorización de horas extra' }));
  await waitFor(() => expect(setEmployeeOvertimeAuthorization).toHaveBeenCalledWith(employee.id, true, 'test-csrf'));
  expect(await screen.findByText('Autorización de horas extra guardada.')).toBeInTheDocument();
  expect(getEmployeeOvertime).toHaveBeenCalledWith(employee.id);
});

it('conserva la autorización editada y no muestra éxito cuando el backend rechaza el cambio', async () => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(setEmployeeOvertimeAuthorization).mockRejectedValue(new Error('conflicto de autorización'));
  mount();
  await screen.findByText('No autorizado');
  fireEvent.click(screen.getByRole('button', { name: 'Editar autorización de horas extra' }));
  fireEvent.click(screen.getByLabelText('Permitir realizar horas extra'));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar autorización de horas extra' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar la operación');
  expect(screen.getByLabelText('Permitir realizar horas extra')).toBeChecked();
  expect(screen.queryByText('Autorización de horas extra guardada.')).not.toBeInTheDocument();
});
