import { authenticatedSessionSchema, publicUserSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { getCurrentSession } from '../api/auth';
import { createUser, listUsers, resetPassword, revokeSessions, updateUser } from '../api/users';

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
  vi.mocked(getCurrentSession).mockResolvedValue(authenticatedSessionSchema.parse({ user: { ...account, id: '00000000-0000-4000-8000-000000000001', roles: ['ADMIN'] }, csrfToken: csrf }));
  vi.mocked(listUsers).mockResolvedValue([account, secondAccount]);
  vi.mocked(updateUser).mockResolvedValue(account);
  vi.mocked(resetPassword).mockResolvedValue(undefined);
  vi.mocked(revokeSessions).mockResolvedValue(undefined);
  window.history.replaceState({}, '', '/admin/users');
});
afterEach(() => { cleanup(); vi.resetAllMocks(); window.history.replaceState({}, '', '/'); });

async function renderPage() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
  return screen.findByRole('table', { name: 'Cuentas registradas' });
}

describe('Administración de cuentas', () => {
  it('muestra los datos de la API y combina búsqueda, rol y habilitación', async () => {
    const table = await renderPage();
    expect(await within(table).findByText(account.username)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar por rol'), { target: { value: 'AUDITOR' } });
    expect(within(table).queryByText(account.username)).not.toBeInTheDocument();
    expect(within(table).getByText(secondAccount.username)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar por estado de cuenta'), { target: { value: 'enabled' } });
    expect(screen.getByText('No hay cuentas que coincidan con los filtros.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar por estado de cuenta'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Buscar por nombre o usuario'), { target: { value: 'inexistente' } });
    expect(within(table).queryByText(secondAccount.username)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Crear nuevo usuario' })).not.toBeInTheDocument();
  });

  it('guarda nombre, roles y habilitación con el CSRF vigente', async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Editar cuenta: ${account.username}` }));
    const dialog = screen.getByRole('dialog', { name: 'Editar cuenta' });
    fireEvent.change(within(dialog).getByLabelText('Nombre visible'), { target: { value: 'Nombre actualizado' } });
    fireEvent.click(within(dialog).getByLabelText('Administrador'));
    fireEvent.click(within(dialog).getByLabelText('Habilitada'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(account.id, { displayName: 'Nombre actualizado', enabled: false, roles: ['EMPLOYEE', 'ADMIN'] }, csrf));
    expect(await within(dialog).findByText('Cambios guardados.')).toBeInTheDocument();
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
    const dialog = screen.getByRole('dialog', { name: 'Administrar acceso' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revocar sesiones' }));
    await waitFor(() => expect(revokeSessions).toHaveBeenCalledWith(secondAccount.id, csrf));
    expect(await within(dialog).findByText('Sesiones revocadas.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByLabelText('Habilitada'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(secondAccount.id, { displayName: secondAccount.displayName, roles: ['AUDITOR'], enabled: true }, csrf));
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

  it('evita envíos duplicados y actualiza el listado al completar con el CSRF vigente', async () => {
    let complete!: (value: typeof account) => void;
    vi.mocked(createUser).mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    const dialog = await openCreateForm();
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Selecciona un rol' }), { target: { value: 'ADMIN,EMPLOYEE' } });
    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1));
    expect(createUser).toHaveBeenCalledWith({ username: 'nueva.cuenta', displayName: 'Nueva cuenta', temporaryPassword: 'solo-prueba-12345', roles: ['ADMIN', 'EMPLOYEE'] }, csrf);
    expect(within(dialog).getByRole('button', { name: 'Creando…' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(dialog).toBeInTheDocument();
    const created = { ...account, username: 'nueva.cuenta', displayName: 'Nueva cuenta' };
    vi.mocked(listUsers).mockResolvedValue([created, secondAccount]);
    complete(created);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('nueva.cuenta')).toBeInTheDocument();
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
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Selecciona un rol' }), { target: { value: 'EMPLOYEE' } });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No fue posible crear la cuenta');
    expect(input).toHaveValue('nueva.cuenta');
    expect(within(dialog).getByLabelText('Nombre de la persona')).toHaveValue('Nueva cuenta');
    expect(within(dialog).getByRole('button', { name: 'Crear usuario' })).toBeEnabled();
  });
});
