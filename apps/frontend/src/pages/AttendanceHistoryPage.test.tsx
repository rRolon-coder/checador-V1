import { authenticatedSessionSchema, type Role } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';

// A session fixture only; no attendance records or movement types are invented.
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

it('muestra la estructura vacía, permite limpiar fechas y no consulta servicios inexistentes', async () => {
  const fetchMock = renderHistory('ADMIN');
  expect(await screen.findByRole('heading', { name: 'Historial de asistencia' })).toBeInTheDocument();
  const table = screen.getByRole('table', { name: 'Registros de asistencia' });
  expect(within(table).getAllByRole('columnheader')).toHaveLength(7);
  expect(within(table).getAllByRole('row')).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('estará disponible próximamente');
  expect(screen.getByRole('combobox', { name: 'Trabajador' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: 'Tipo de movimiento' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Aplicar filtros' })).toBeDisabled();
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
