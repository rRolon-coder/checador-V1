import { employeeSummarySchema, publicUserSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { changeEmployeeStatus, findEmployeeForUser } from '../../api/employees';
import { updateUser } from '../../api/users';
import { EmployeeStatusModal } from './EmployeeStatusModal';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'a'.repeat(64) } }) }));
vi.mock('../../api/employees', () => ({ changeEmployeeStatus: vi.fn(), findEmployeeForUser: vi.fn() }));
vi.mock('../../api/users', () => ({ updateUser: vi.fn(), revokeSessions: vi.fn() }));

const user = publicUserSchema.parse({
  id: '00000000-0000-4000-8000-000000000611', username: 'trabajador.prueba', displayName: 'Trabajador de prueba',
  enabled: true, mustChangePassword: false, roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
});
const employee = employeeSummarySchema.parse({
  id: '00000000-0000-4000-8000-000000000612', employeeNumber: 'EMP-611', fullName: user.displayName,
  hireDate: null, userId: user.id, status: 'ACTIVE', phoneE164: null, createdAt: user.createdAt, updatedAt: user.updatedAt,
});
const dialogMethods = ['showModal', 'close'] as const;
const originalDialogMethods = dialogMethods.map((method) => Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, method));

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});

afterAll(() => {
  dialogMethods.forEach((method, index) => {
    const original = originalDialogMethods[index];
    if (original) Object.defineProperty(HTMLDialogElement.prototype, method, original);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, method);
  });
});

function mount(currentEmployee: typeof employee | null = employee, currentUser = user) {
  vi.mocked(findEmployeeForUser).mockResolvedValue(currentEmployee);
  const onClose = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><EmployeeStatusModal user={currentUser} onClose={onClose} onCompleteEmployee={vi.fn()} onEditAccount={vi.fn()} onResetPassword={vi.fn()} /></QueryClientProvider>);
  return onClose;
}

async function choose(dialog: HTMLElement, option: string) {
  fireEvent.click(within(dialog).getByRole('combobox'));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

beforeEach(() => {
  vi.mocked(changeEmployeeStatus).mockResolvedValue({
    id: '00000000-0000-4000-8000-000000000613', employeeId: employee.id, previousStatus: 'ACTIVE', status: 'SUSPENDED',
    reason: 'Permiso', effectiveFrom: '2030-01-15T00:00:00.000Z', suspensionEndDate: null, recordedAt: '2030-01-15T00:00:00.000Z', actorId: user.id, contentHash: 'a'.repeat(64),
  });
  vi.mocked(updateUser).mockResolvedValue(user);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('muestra únicamente las acciones laborales que corresponden al estado actual', async () => {
  mount();
  const dialog = await screen.findByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await screen.findByText('Estado laboral actual:');
  fireEvent.click(within(dialog).getByRole('combobox'));
  expect(await screen.findByRole('option', { name: 'Baja temporal' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Baja definitiva' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Reactivar trabajador' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Deshabilitar cuenta' })).toBeInTheDocument();
});

it('valida el motivo de suspensión y envía el employeeId con CSRF', async () => {
  const onClose = mount();
  const dialog = await screen.findByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await choose(dialog, 'Baja temporal');
  const reasonField = within(dialog).getByLabelText('Motivo (obligatorio)');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  expect(reasonField).toBeRequired();
  expect(reasonField).toBeInvalid();
  expect(reasonField).toHaveProperty('validity.valueMissing', true);
  expect(changeEmployeeStatus).not.toHaveBeenCalled();
  expect(dialog).toBeInTheDocument();
  expect(within(dialog).queryByText('Sesiones revocadas.')).not.toBeInTheDocument();
  fireEvent.change(reasonField, { target: { value: 'Permiso autorizado' } });
  expect(reasonField).toBeValid();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(changeEmployeeStatus).toHaveBeenCalledTimes(1));
  expect(changeEmployeeStatus).toHaveBeenCalledWith(employee.id, { status: 'SUSPENDED', reason: 'Permiso autorizado', suspensionEndDate: null }, 'a'.repeat(64));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

it('separa el acceso de la cuenta del estado laboral', async () => {
  mount();
  const dialog = await screen.findByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await choose(dialog, 'Deshabilitar cuenta');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(updateUser).toHaveBeenCalledWith(user.id, { enabled: false }, 'a'.repeat(64)));
  expect(changeEmployeeStatus).not.toHaveBeenCalled();
});

it('conserva el modal y no muestra éxito si el backend rechaza una acción', async () => {
  vi.mocked(updateUser).mockRejectedValue(new Error('error interno no visible'));
  mount();
  const dialog = await screen.findByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await choose(dialog, 'Deshabilitar cuenta');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('No fue posible completar la operación');
  expect(dialog).toBeInTheDocument();
  expect(within(dialog).queryByText('Sesiones revocadas.')).not.toBeInTheDocument();
});

it('no ofrece acciones laborales a una cuenta AUDITOR sin trabajador vinculado', async () => {
  const auditor = publicUserSchema.parse({ ...user, id: '00000000-0000-4000-8000-000000000614', username: 'auditor.prueba', roles: ['AUDITOR'] });
  mount(null, auditor);
  const dialog = await screen.findByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await screen.findByText('Esta cuenta no tiene un trabajador vinculado.');
  fireEvent.click(within(dialog).getByRole('combobox'));
  expect(screen.queryByRole('option', { name: 'Baja temporal' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Completar perfil' })).not.toBeInTheDocument();
});
