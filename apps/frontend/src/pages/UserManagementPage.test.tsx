import { calendarDaySchema, reportExamples, employeeSummarySchema, authenticatedSessionSchema, publicUserSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { getUserAttendance } from '../api/userAttendance';
vi.mock('../api/userAttendance', () => ({ getUserAttendance: vi.fn(), userAttendanceQueryKey: ['users', 'attendance'] }));
import { getCurrentSession } from '../api/auth';
import { ApiClientError } from '../api/client';
import { createUser, listUsers, resetPassword, revokeSessions, updateUser } from '../api/users';

import { getEmployee, listScheduleAssignedEmployeeIds, listSchedules, setEmployeePhone } from '../api/employeeManagement';
vi.mock('../api/employeeManagement', () => ({ getEmployee: vi.fn(), listScheduleAssignedEmployeeIds: vi.fn(), listSchedules: vi.fn(), setEmployeePhone: vi.fn() }));

import { listEmployees, createEmployee, findEmployeeForUser, changeEmployeeStatus } from '../api/employees';

vi.mock('../api/employees', () => ({ listEmployees: vi.fn(), createEmployee: vi.fn(), findEmployeeForUser: vi.fn(), changeEmployeeStatus: vi.fn() }));
vi.mock('../api/auth', () => ({ getCurrentSession: vi.fn(), logout: vi.fn() }));
vi.mock('../api/users', () => ({ listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), resetPassword: vi.fn(), revokeSessions: vi.fn() }));

// Contract-validated fixtures used exclusively by tests.
const account = publicUserSchema.parse({
  id: '00000000-0000-4000-8000-000000000002', username: 'cuenta.prueba',
  displayName: 'Cuenta de prueba', enabled: true, mustChangePassword: false,
  roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
});
const secondAccount = publicUserSchema.parse({ ...account, id: '00000000-0000-4000-8000-000000000003', username: 'auditor.prueba', displayName: 'Auditor de prueba', roles: ['AUDITOR'], enabled: false });
const csrf = 'a'.repeat(64);
const dialogMethods = ['showModal', 'close'] as const;
const originals = dialogMethods.map((method) => Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, method));

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } });
});
afterAll(() => {
  dialogMethods.forEach((method, index) => {
    const original = originals[index];
    if (original) Object.defineProperty(HTMLDialogElement.prototype, method, original);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, method);
  });
});
beforeEach(() => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(listScheduleAssignedEmployeeIds).mockResolvedValue([]);
  vi.mocked(listSchedules).mockResolvedValue([]);
  vi.mocked(getEmployee).mockResolvedValue({ ...employee, currentSchedule: null, authorizedZones: [] });
  vi.mocked(getUserAttendance).mockResolvedValue({ items: [], localDate: '2030-01-15', timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z' });
  vi.mocked(findEmployeeForUser).mockResolvedValue(null);
  vi.mocked(createEmployee).mockResolvedValue({ ...employee, status: 'ACTIVE', currentSchedule: null, authorizedZones: [] });
  vi.mocked(getCurrentSession).mockResolvedValue(authenticatedSessionSchema.parse({ user: { ...account, id: '00000000-0000-4000-8000-000000000001', roles: ['ADMIN'] }, csrfToken: csrf }));
  vi.mocked(listUsers).mockResolvedValue([account, secondAccount]);
  vi.mocked(updateUser).mockResolvedValue(account);
  vi.mocked(resetPassword).mockResolvedValue(undefined);
  vi.mocked(revokeSessions).mockResolvedValue(undefined);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  window.history.replaceState({}, '', '/admin/users');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

async function renderPage() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
  return screen.findByRole('table', { name: 'Cuentas registradas' });
}

describe('Administración de cuentas', () => {
  it('muestra los datos de la API y combina búsqueda, rol y habilitación', async () => {
    const table = await renderPage();
    expect(await within(table).findByText(account.username)).toBeInTheDocument();
    await choosePageOption('Filtrar por rol', 'Auditor');
    expect(within(table).queryByText(account.username)).not.toBeInTheDocument();
    expect(within(table).getByText(secondAccount.username)).toBeInTheDocument();
    await choosePageOption('Filtrar por estado operativo', 'En jornada');
    expect(screen.getByText('No hay cuentas que coincidan con los filtros.')).toBeInTheDocument();
    await choosePageOption('Filtrar por estado operativo', 'Todos los estados');
    fireEvent.change(screen.getByLabelText('Buscar por nombre, usuario o número'), { target: { value: 'inexistente' } });
    expect(within(table).queryByText(secondAccount.username)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Crear nuevo usuario' })).not.toBeInTheDocument();
  });

  it('guarda nombre, roles y habilitación con el CSRF vigente', async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Editar cuenta: ${account.username}` }));
    const dialog = await screen.findByRole('dialog', { name: account.displayName });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Editar nombre visible' }));
    fireEvent.change(within(dialog).getByLabelText('Nombre visible de la cuenta'), { target: { value: 'Nombre actualizado' } });
    await chooseCustomOption(dialog, 'ADMIN,EMPLOYEE');
    expect(within(dialog).getByText(account.username)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('switch'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(account.id, { displayName: 'Nombre actualizado', enabled: false, roles: ['ADMIN', 'EMPLOYEE'] }, csrf));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nombre actualizado' })).not.toBeInTheDocument());
  });

  it('restablece contraseña temporal y limpia el campo al completar', async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Restablecer contraseña: ${account.username}` }));
    const dialog = screen.getByRole('dialog', { name: 'Restablecer contraseña' });
    const input = within(dialog).getByLabelText('Nueva contraseña temporal');
    expect(within(dialog).getByRole('button', { name: 'Restablecer' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'solo-prueba-12345' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith(account.id, { temporaryPassword: 'solo-prueba-12345' }, csrf));
    expect(await within(dialog).findByText('Contraseña temporal restablecida.')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('mantiene revocación de sesiones y permite rehabilitar una cuenta', async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Administrar acceso: ${secondAccount.username}` }));
    let dialog = screen.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
    await within(dialog).findByText('Esta cuenta no tiene un trabajador vinculado.');
    expect(within(dialog).queryByRole('option', { name: 'Baja temporal' })).not.toBeInTheDocument();
    await chooseCustomOption(dialog, 'sessions');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(revokeSessions).toHaveBeenCalledWith(secondAccount.id, csrf));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: `Administrar acceso: ${secondAccount.username}` }));
    dialog = screen.getByRole('dialog');
    await chooseCustomOption(dialog, 'access');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(secondAccount.id, { enabled: true }, csrf));
  });
});

async function openCreateForm() {
  await renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Registrar usuario' }));
  const dialog = screen.getByRole('dialog', { name: 'Crear nuevo usuario' });
  fireEvent.change(within(dialog).getByLabelText('Nombre de usuario'), { target: { value: 'nueva.cuenta' } });
  fireEvent.change(within(dialog).getByLabelText('Nombre de la persona'), { target: { value: 'Nueva cuenta' } });
  fireEvent.change(within(dialog).getByLabelText('Contraseña temporal'), { target: { value: 'solo-prueba-12345' } });
  return dialog;
}

const selectOptionLabels: Record<string, string> = {
  EMPLOYEE: 'Trabajador', 'ADMIN,EMPLOYEE': 'Administrador y Trabajador', ADMIN: 'Administrador', AUDITOR: 'Auditor',
  SUSPENDED: 'Baja temporal', INACTIVE: 'Baja definitiva', ACTIVE: 'Reactivar trabajador',
  access: 'Habilitar cuenta', sessions: 'Revocar sesiones',
};
async function chooseCustomOption(dialog: HTMLElement, value: string) {
  const trigger = within(dialog).getByRole('combobox');
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${selectOptionLabels[value] ?? value}$`) }));
}
async function choosePageOption(label: string, optionLabel: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${optionLabel}$`) }));
}

describe('Creación de cuentas en modal', () => {
  it('limpia al cancelar o cerrar con Escape sin registrar ni cambiar la ruta', async () => {
    const dialog = await openCreateForm();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar usuario' })).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: 'Registrar usuario' }));
    const reopened = screen.getByRole('dialog', { name: 'Crear nuevo usuario' });
    expect(within(reopened).getByRole('combobox', { name: 'Selecciona un rol' })).toHaveValue('');
    expect(within(reopened).getByRole('combobox', { name: 'Selecciona un rol' })).toBeInvalid();
    expect(within(reopened).getByLabelText('Nombre de usuario')).toHaveValue('');
    expect(within(reopened).getByLabelText('Nombre de la persona')).toHaveValue('');
    expect(within(reopened).getByLabelText('Contraseña temporal')).toHaveValue('');
    fireEvent(reopened, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(createUser).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/admin/users');
  });

  it.each(['EMPLOYEE', 'ADMIN,EMPLOYEE'])('crea y vincula el trabajador para %s sin envíos duplicados', async (selectedRole) => {
    let complete!: (value: typeof account) => void;
    vi.mocked(createUser).mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    const dialog = await openCreateForm();
    await chooseCustomOption(dialog, selectedRole);
    expect(within(dialog).getByLabelText('Número de empleado')).toBeVisible();
    expect(within(dialog).getByLabelText('Número de empleado')).toBeRequired();
    fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP001' } });
    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1));
    expect(createUser).toHaveBeenCalledWith({ username: 'nueva.cuenta', displayName: 'Nueva cuenta', temporaryPassword: 'solo-prueba-12345', roles: selectedRole.split(',') }, csrf);
    expect(within(dialog).getByRole('button', { name: 'Creando…' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(dialog).toBeInTheDocument();
    const created = publicUserSchema.parse({ ...account, username: 'nueva.cuenta', displayName: 'Nueva cuenta', roles: selectedRole.split(',') });
    vi.mocked(listUsers).mockResolvedValue([created, secondAccount]);
    vi.mocked(listEmployees).mockResolvedValue([{ ...employee, userId: created.id, employeeNumber: 'EMP001' }]);
    complete(created);
    await waitFor(() => expect(createEmployee).toHaveBeenCalledWith({ employeeNumber: 'EMP001', fullName: created.displayName, userId: created.id }, csrf));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('nueva.cuenta')).toBeInTheDocument();
    expect(await screen.findByText('EMP001')).toBeInTheDocument();
    expect(listUsers).toHaveBeenCalledTimes(2);
  });

  it('valida con el contrato y conserva los campos cuando falla la API', async () => {
    vi.mocked(createUser).mockRejectedValue(new Error('internal details must not be exposed'));
    const dialog = await openCreateForm();
    const input = within(dialog).getByLabelText('Nombre de usuario');
    fireEvent.change(input, { target: { value: 'usuario inválido' } });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Revisa usuario');
    expect(createUser).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'nueva.cuenta' } });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(createUser).not.toHaveBeenCalled();
    await chooseCustomOption(dialog, 'EMPLOYEE');
    fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP001' } });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No fue posible crear la cuenta');
    expect(createEmployee).not.toHaveBeenCalled();
    expect(input).toHaveValue('nueva.cuenta');
    expect(within(dialog).getByLabelText('Nombre de la persona')).toHaveValue('Nueva cuenta');
    expect(within(dialog).getByRole('button', { name: 'Crear usuario' })).toBeEnabled();
  });
});

// Contract-validated worker fixture; its identity deliberately differs from the account.
const employee = employeeSummarySchema.parse({ id: '00000000-0000-4000-8000-000000000101',
  employeeNumber: 'EMP-001', fullName: account.displayName, hireDate: '2024-02-01', userId: account.id,
  status: 'ACTIVE', phoneE164: null, createdAt: account.createdAt, updatedAt: account.updatedAt });

it('valida suspensión, evita duplicados y conserva el modal ante errores', async () => {
  vi.mocked(findEmployeeForUser).mockResolvedValue(employee);
  let reject!: (error: Error) => void;
  vi.mocked(changeEmployeeStatus).mockReturnValue(new Promise((_resolve, rejectPromise) => { reject = rejectPromise; }));
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: `Administrar acceso: ${account.username}` }));
  const dialog = screen.getByRole('dialog');
  await within(dialog).findByText('Activo');
  await chooseCustomOption(dialog, 'SUSPENDED');
  fireEvent.submit(dialog.querySelector('form')!);
  expect(changeEmployeeStatus).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText('Motivo (obligatorio)'), { target: { value: 'Permiso' } });
  fireEvent.change(within(dialog).getByLabelText('Fecha de finalización (opcional)'), { target: { value: '2030-02-10' } });
  fireEvent.submit(dialog.querySelector('form')!);
  fireEvent.submit(dialog.querySelector('form')!);
  await waitFor(() => expect(changeEmployeeStatus).toHaveBeenCalledTimes(1));
  expect(changeEmployeeStatus).toHaveBeenCalledWith(employee.id, { status: 'SUSPENDED', reason: 'Permiso', suspensionEndDate: '2030-02-10' }, csrf);
  expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  reject(new Error('private internal error'));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('No fue posible completar');
  expect(within(dialog).getByLabelText('Motivo (obligatorio)')).toHaveValue('Permiso');
  expect(updateUser).not.toHaveBeenCalled();
});

it.each(['INACTIVE', 'ACTIVE'] as const)('envía %s sin fecha ni motivo y actualiza al completar', async (status) => {
  const employeeForAction = status === 'ACTIVE' ? { ...employee, status: 'SUSPENDED' as const } : employee;
  vi.mocked(findEmployeeForUser).mockResolvedValue(employeeForAction);
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: `Administrar acceso: ${account.username}` }));
  const dialog = screen.getByRole('dialog');
  await within(dialog).findByText(status === 'ACTIVE' ? 'Suspendido' : 'Activo');
  await chooseCustomOption(dialog, status);
  expect(within(dialog).queryByLabelText('Fecha de finalización (opcional)')).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(changeEmployeeStatus).toHaveBeenCalledWith(employee.id, { status, reason: null }, csrf);
  expect(listUsers).toHaveBeenCalledTimes(2);
  expect(updateUser).not.toHaveBeenCalled();
});

it('cancela sin guardar y permite suspensión sin fecha final', async () => {
  vi.mocked(findEmployeeForUser).mockResolvedValue(employee);
  await renderPage();
  const trigger = await screen.findByRole('button', { name: `Administrar acceso: ${account.username}` });
  fireEvent.click(trigger);
  let dialog = screen.getByRole('dialog');
  await within(dialog).findByText('Activo');
  await chooseCustomOption(dialog, 'SUSPENDED');
  fireEvent.change(within(dialog).getByLabelText('Motivo (obligatorio)'), { target: { value: 'Permiso' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  expect(changeEmployeeStatus).not.toHaveBeenCalled();
  await waitFor(() => expect(trigger).toHaveFocus());
  fireEvent.click(trigger);
  dialog = screen.getByRole('dialog');
  await within(dialog).findByText('Activo');
  await chooseCustomOption(dialog, 'SUSPENDED');
  fireEvent.change(within(dialog).getByLabelText('Motivo (obligatorio)'), { target: { value: 'Permiso' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  await waitFor(() => expect(changeEmployeeStatus).toHaveBeenCalledWith(employee.id, { status: 'SUSPENDED', reason: 'Permiso', suspensionEndDate: null }, csrf));
});

it.each(['ADMIN', 'AUDITOR'])('crea %s sin campos ni solicitudes laborales', async (role) => {
  vi.mocked(createUser).mockResolvedValue({ ...account, roles: [role as 'ADMIN' | 'AUDITOR'] });
  const dialog = await openCreateForm();
  await chooseCustomOption(dialog, role);
  expect(within(dialog).queryByLabelText('Número de empleado')).not.toBeInTheDocument();
  fireEvent.submit(dialog.querySelector('form')!);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(createUser).toHaveBeenCalledTimes(1);
  expect(createEmployee).not.toHaveBeenCalled();
  expect(findEmployeeForUser).not.toHaveBeenCalled();
});

it('valida el número antes de crear la cuenta y reintenta solo el perfil tras un conflicto', async () => {
  const created = { ...account, username: 'nueva.cuenta', displayName: 'Nueva cuenta' };
  vi.mocked(createUser).mockResolvedValue(created);
  vi.mocked(createEmployee).mockRejectedValueOnce(new ApiClientError(409, {
    code: 'EMPLOYEE_CONFLICT', message: 'El número de trabajador o la cuenta ya están vinculados.', requestId: 'test-conflict',
  }));
  const dialog = await openCreateForm();
  await chooseCustomOption(dialog, 'EMPLOYEE');
  const number = within(dialog).getByLabelText('Número de empleado');
  for (const invalid of ['', '   ', 'X'.repeat(41)]) {
    fireEvent.change(number, { target: { value: invalid } });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(createUser).not.toHaveBeenCalled();
  }
  fireEvent.change(number, { target: { value: 'EMP001' } });
  fireEvent.submit(dialog.querySelector('form')!);
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('El número de trabajador o la cuenta ya están vinculados.');
  expect(within(dialog).getByRole('status')).toHaveTextContent('La cuenta ya existe');
  expect(within(dialog).getByLabelText('Nombre de usuario')).toBeDisabled();
  expect(within(dialog).queryByLabelText('Contraseña temporal')).not.toBeInTheDocument();
  fireEvent.change(number, { target: { value: 'EMP002' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Completar perfil' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(createUser).toHaveBeenCalledTimes(1);
  expect(createEmployee).toHaveBeenCalledTimes(2);
  expect(createEmployee).toHaveBeenLastCalledWith({ employeeNumber: 'EMP002', fullName: created.displayName, userId: created.id }, csrf);
});

it('recupera un alta parcial tras cerrar y recargar, y el modal reconoce las opciones laborales', async () => {
  vi.mocked(createUser).mockResolvedValue(account);
  vi.mocked(createEmployee).mockRejectedValueOnce(new Error('network'));
  const dialog = await openCreateForm();
  await chooseCustomOption(dialog, 'EMPLOYEE');
  fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP001' } });
  fireEvent.submit(dialog.querySelector('form')!);
  await within(dialog).findByRole('alert');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
  cleanup();
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: `Administrar acceso: ${account.username}` }));
  fireEvent.click(await screen.findByRole('button', { name: 'Completar perfil de trabajador' }));
  const recovery = screen.getByRole('dialog', { name: 'Completar perfil de trabajador' });
  expect(within(recovery).getByLabelText('Nombre de usuario')).toHaveValue(account.username);
  vi.mocked(createEmployee).mockImplementationOnce(() => {
    const linked = { ...employee, status: 'ACTIVE' as const };
    vi.mocked(findEmployeeForUser).mockResolvedValue(linked);
    return Promise.resolve({ ...linked, currentSchedule: null, authorizedZones: [] });
  });
  fireEvent.change(within(recovery).getByLabelText('Número de empleado'), { target: { value: 'EMP001' } });
  fireEvent.click(within(recovery).getByRole('button', { name: 'Completar perfil' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(createUser).toHaveBeenCalledTimes(1);
  expect(createEmployee).toHaveBeenLastCalledWith({ employeeNumber: 'EMP001', fullName: account.displayName, userId: account.id }, csrf);
  vi.mocked(findEmployeeForUser).mockResolvedValue({ ...employee, status: 'SUSPENDED' });
  fireEvent.click(screen.getByRole('button', { name: `Administrar acceso: ${account.username}` }));
  const accessDialog = screen.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await waitFor(() => expect(findEmployeeForUser).toHaveBeenCalledWith(account.id));
  await within(accessDialog).findByText(/Estado laboral actual:/);
  fireEvent.click(within(accessDialog).getByRole('combobox'));
  expect(screen.queryByRole('option', { name: 'Baja temporal' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Baja definitiva' })).toBeInTheDocument();
  expect(screen.queryByText('Esta cuenta no tiene un trabajador vinculado.')).not.toBeInTheDocument();
});

it('reconcilia un perfil ya creado cuando se perdió la respuesta, sin duplicarlo', async () => {
  vi.mocked(createUser).mockResolvedValue(account);
  vi.mocked(createEmployee).mockRejectedValueOnce(new Error('response lost'));
  const dialog = await openCreateForm();
  await chooseCustomOption(dialog, 'EMPLOYEE');
  fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP001' } });
  fireEvent.submit(dialog.querySelector('form')!);
  await within(dialog).findByRole('alert');
  vi.mocked(findEmployeeForUser).mockResolvedValue(employee);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Completar perfil' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(createUser).toHaveBeenCalledTimes(1);
  expect(createEmployee).toHaveBeenCalledTimes(1);
});


it('actualiza el campo laboral al alternar todos los roles del selector', async () => {
  const dialog = await openCreateForm();
  const select = within(dialog).getByRole('combobox', { name: 'Selecciona un rol' });
  for (const role of ['EMPLOYEE', 'ADMIN', 'ADMIN,EMPLOYEE', 'EMPLOYEE', 'AUDITOR', 'EMPLOYEE']) {
    await chooseCustomOption(dialog, role);
    expect(select).toHaveValue(role);
    if (role.split(',').includes('EMPLOYEE')) {
      const input = within(dialog).getByLabelText('Número de empleado');
      expect(input).toBeVisible();
      expect(input).toBeRequired();
      expect(input).toHaveAttribute('placeholder', 'Ej. EMP001');
    } else {
      expect(within(dialog).queryByLabelText('Número de empleado')).not.toBeInTheDocument();
    }
  }
  expect(createUser).not.toHaveBeenCalled();
  expect(createEmployee).not.toHaveBeenCalled();
});


it('muestra números por userId y conserva el guion sin perfil laboral', async () => {
  vi.mocked(listEmployees).mockResolvedValue([
    { ...employee, id: secondAccount.id, userId: null, employeeNumber: 'SIN-CUENTA' },
    employee,
  ]);
  await renderPage();
  expect(await screen.findByText(employee.employeeNumber)).toBeInTheDocument();
  const workerRow = screen.getByText(account.username).closest('tr')!;
  expect(within(workerRow).getByText(employee.employeeNumber)).toBeInTheDocument();
  const auditorRow = screen.getByText(secondAccount.username).closest('tr')!;
  expect(within(auditorRow).getByLabelText('Número de empleado no disponible')).toHaveTextContent('—');
  expect(screen.queryByText('SIN-CUENTA')).not.toBeInTheDocument();
});

it('mantiene cuentas visibles si falla la consulta laboral y recupera números al actualizar', async () => {
  vi.mocked(listEmployees).mockRejectedValueOnce(new Error('network'));
  await renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible actualizar los perfiles');
  expect(screen.getByText(account.username)).toBeInTheDocument();
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar consulta de perfiles' }));
  expect(await screen.findByText(employee.employeeNumber)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(listUsers).toHaveBeenCalledTimes(1);
  expect(listEmployees).toHaveBeenCalledTimes(2);
});


it('usa el estado agrupado y lo actualiza automáticamente cada 60 segundos sin botón manual', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.mocked(listEmployees).mockResolvedValue([{ ...employee, userId: account.id, fullName: 'Nombre laboral distinto', status: 'SUSPENDED' }]);
  const day = calendarDaySchema.parse({ ...reportExamples.calendar, employeeId: employee.id, operationalState: 'WORKING', originalStatus: 'OPEN', originalDayId: '00000000-0000-4000-8000-000000000401' });
  vi.mocked(getUserAttendance).mockResolvedValue({ items: [day], localDate: day.localDate, timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z' });
  vi.mocked(listUsers).mockResolvedValue([{ ...account, enabled: false }, secondAccount]);
  const table = await renderPage();
  expect(await within(table).findByText('En jornada')).toBeInTheDocument();
  expect(within(table).getByText('Nombre laboral distinto')).toHaveAttribute('title', expect.stringContaining(account.displayName));
  await choosePageOption('Filtrar por estado operativo', 'En jornada');
  expect(within(table).queryByText(secondAccount.username)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Buscar por nombre, usuario o número'), { target: { value: employee.employeeNumber } });
  expect(within(table).getByText(account.username)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Número y nombre laboral corresponden/)).not.toBeInTheDocument();
  vi.mocked(getUserAttendance).mockResolvedValue({ items: [{ ...day, operationalState: 'ON_PERMISSION' }], localDate: day.localDate, timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:01:00.000Z' });
  await choosePageOption('Filtrar por estado operativo', 'Todos los estados');
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  await waitFor(() => expect(getUserAttendance).toHaveBeenCalledTimes(2));
  expect(await within(table).findByText('En salida temporal')).toBeInTheDocument();
});

it('conserva cuentas y muestra estado desconocido si falla la consulta agrupada', async () => {
  vi.mocked(listEmployees).mockResolvedValue([{ ...employee, userId: account.id }]);
  vi.mocked(getUserAttendance).mockRejectedValue(new Error('No disponible'));
  const table = await renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible consultar todos los estados');
  expect(screen.getByLabelText('Filtrar por estado operativo')).toBeDisabled();
  expect(within(table).getByText(account.username)).toBeInTheDocument();
  expect(within(table).getByLabelText('Estado de asistencia no disponible')).toHaveTextContent('—');
});


describe('Teléfono de contacto opcional en registro', () => {
  it('muestra el teléfono para ambos roles laborales y lo oculta para ADMIN/AUDITOR', async () => {
    const dialog = await openCreateForm();
    for (const value of ['EMPLOYEE', 'ADMIN,EMPLOYEE']) {
      await chooseCustomOption(dialog, value);
      expect(within(dialog).getByLabelText('Teléfono de contacto (opcional)')).toHaveValue('+52');
    }
    for (const value of ['ADMIN', 'AUDITOR']) {
      await chooseCustomOption(dialog, value);
      expect(within(dialog).queryByLabelText('Teléfono de contacto (opcional)')).not.toBeInTheDocument();
    }
  });

  it('rechaza formato inválido antes de crear la cuenta', async () => {
    const dialog = await openCreateForm();
    await chooseCustomOption(dialog, 'EMPLOYEE');
    fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP-NEW' } });
    fireEvent.change(within(dialog).getByLabelText('Teléfono de contacto (opcional)'), { target: { value: '555abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('teléfono internacional');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('reintenta sólo el teléfono con el ID laboral real y reconoce una respuesta perdida', async () => {
    vi.mocked(createUser).mockResolvedValue(account);
    vi.mocked(setEmployeePhone).mockRejectedValue(new TypeError('offline'));
    const dialog = await openCreateForm();
    await chooseCustomOption(dialog, 'EMPLOYEE');
    fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP-NEW' } });
    fireEvent.change(within(dialog).getByLabelText('Teléfono de contacto (opcional)'), { target: { value: '+52 55 1234 5678' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('La cuenta y el perfil laboral ya están creados');
    expect(setEmployeePhone).toHaveBeenCalledWith(employee.id, '+525512345678', csrf);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Guardar teléfono' })).toBeEnabled());
    vi.mocked(getEmployee).mockResolvedValue({ ...employee, currentSchedule: null, authorizedZones: [], phoneE164: '+525512345678' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar teléfono' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(createEmployee).toHaveBeenCalledTimes(1);
    expect(setEmployeePhone).toHaveBeenCalledTimes(1);
  });

  it('permite terminar sin teléfono después de un error sin eliminar ni duplicar el perfil', async () => {
    vi.mocked(createUser).mockResolvedValue(account);
    vi.mocked(setEmployeePhone).mockRejectedValue(new TypeError('offline'));
    const dialog = await openCreateForm();
    await chooseCustomOption(dialog, 'ADMIN,EMPLOYEE');
    fireEvent.change(within(dialog).getByLabelText('Número de empleado'), { target: { value: 'EMP-NEW' } });
    fireEvent.change(within(dialog).getByLabelText('Teléfono de contacto (opcional)'), { target: { value: '+525512345678' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));
    await within(dialog).findByRole('alert');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Guardar teléfono' })).toBeEnabled());
    fireEvent.change(within(dialog).getByLabelText('Teléfono de contacto (opcional)'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Finalizar sin teléfono' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createEmployee).toHaveBeenCalledTimes(1);
    expect(setEmployeePhone).toHaveBeenCalledTimes(1);
  });
});
