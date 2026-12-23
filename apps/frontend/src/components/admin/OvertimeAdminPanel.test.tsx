import { employeeSummarySchema, overtimeBalanceSchema, estimateSchema, periodSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listEmployees } from '../../api/employees';
import { getOvertimeBalances, getOvertimeEstimates, getOvertimePeriods } from '../../api/overtimeAdmin';
import { OvertimeAdminPanel, type OvertimeView } from './OvertimeAdminPanel';

vi.mock('../../api/employees', () => ({ listEmployees: vi.fn() }));
vi.mock('../../api/overtimeAdmin', async importOriginal => ({ ...await importOriginal<typeof import('../../api/overtimeAdmin')>(), getOvertimeBalances: vi.fn(), getOvertimeEstimates: vi.fn(), getOvertimePeriods: vi.fn() }));

const employee = employeeSummarySchema.parse({ id: '00000000-0000-4000-8000-000000000101', employeeNumber: 'EMP-001', fullName: 'Ana Pérez', hireDate: null, userId: null, status: 'ACTIVE', phoneE164: null, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z' });
const secondEmployee = employeeSummarySchema.parse({ id: '00000000-0000-4000-8000-000000000102', employeeNumber: 'EMP-002', fullName: 'Luis Gómez', hireDate: null, userId: null, status: 'ACTIVE', phoneE164: null, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z' });

function renderPanel(view: OvertimeView) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><OvertimeAdminPanel view={view} header={<h1>Horas extra</h1>} /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(listEmployees).mockResolvedValue([employee, secondEmployee]);
  vi.mocked(getOvertimeBalances).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  vi.mocked(getOvertimePeriods).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  vi.mocked(getOvertimeEstimates).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('presenta balances con límite diario, límite semanal, saldo y valores desconocidos sin recalcularlos', async () => {
  vi.mocked(getOvertimeBalances).mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [overtimeBalanceSchema.parse({
    employeeId: employee.id, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20', dailyLimitMinutes: 240,
    weeklyLimitMinutes: null, weeklyConsumedMinutes: 1500, weeklyRemainingMinutes: 0, availableTodayMinutes: 30,
    canStart: false, restriction: 'OVERTIME_WEEKLY_LIMIT_REACHED', status: 'COMPLETED', startWindowOpensAt: null,
    startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null,
  })] });
  renderPanel('balances');

  const table = within(await screen.findByRole('region', { name: 'Tabla de balances' })).getByRole('table');
  expect(within(table).getByText('Ana Pérez')).toBeInTheDocument();
  expect(within(table).getByText('4 h')).toBeInTheDocument();
  expect(within(table).getByText('Sin límite')).toBeInTheDocument();
  expect(within(table).getByText('25 h')).toBeInTheDocument();
  expect(within(table).getByText('0 min')).toBeInTheDocument();
  expect(within(table).getByText('OVERTIME_WEEKLY_LIMIT_REACHED')).toBeInTheDocument();
});

it('conserva el identificador de trabajador y reinicia la página al cambiar el filtro de balances', async () => {
  vi.mocked(getOvertimeBalances)
    .mockResolvedValueOnce({ page: 1, pageSize: 1, total: 2, items: [] })
    .mockResolvedValue({ page: 1, pageSize: 1, total: 1, items: [] });
  renderPanel('balances');
  await screen.findByText('Página 1 de 2');
  fireEvent.click(screen.getByRole('combobox', { name: 'Trabajador' }));
  fireEvent.click(await screen.findByRole('option', { name: /Ana Pérez/ }));
  await waitFor(() => expect(getOvertimeBalances).toHaveBeenLastCalledWith({ page: 1, pageSize: 10, employeeId: employee.id }));
});

it('presenta periodos activos y cierres automáticos con paginación diferenciada', async () => {
  vi.mocked(getOvertimePeriods).mockResolvedValue({ page: 1, pageSize: 1, total: 2, items: [periodSchema.parse({
    id: '00000000-0000-4000-8000-000000000301', employeeId: employee.id, workDate: '2030-01-15', status: 'AUTO_CLOSED',
    startedAt: '2030-01-15T23:00:00.000Z', endedAt: null, authorizedUntil: '2030-01-16T01:00:00.000Z', authorizedMinutes: 120,
    permissionMinutes: 0, recognizedMinutes: 60, incidents: ['OVERTIME_EXIT_MISSING'],
  })] });
  renderPanel('periods');

  const table = within(await screen.findByRole('region', { name: 'Tabla de periods' })).getByRole('table');
  expect(within(table).getByText('Cierre automático')).toBeInTheDocument();
  expect(within(table).getByText('1 h')).toBeInTheDocument();
  expect(within(table).getByText('15/01/2030')).toBeInTheDocument();
  expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
});

it('consulta la página siguiente de periodos conservando los filtros de fechas y estado', async () => {
  const pageOne = { page: 1, pageSize: 1, total: 2, items: [] };
  const pageTwo = { page: 2, pageSize: 1, total: 2, items: [periodSchema.parse({
    id: '00000000-0000-4000-8000-000000000302', employeeId: secondEmployee.id, workDate: '2030-01-16', status: 'COMPLETED',
    startedAt: '2030-01-16T22:00:00.000Z', endedAt: '2030-01-16T23:00:00.000Z', authorizedUntil: '2030-01-17T00:00:00.000Z',
    authorizedMinutes: 60, permissionMinutes: 0, recognizedMinutes: 60, incidents: [],
  })] };
  vi.mocked(getOvertimePeriods).mockImplementation(async (input) => input.page === 2 ? pageTwo : pageOne);
  renderPanel('periods');
  await screen.findByText('Página 1 de 2');
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: '2030-01-01' } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: '2030-01-31' } });
  fireEvent.click(screen.getByRole('combobox', { name: 'Estado' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Completado' }));
  await waitFor(() => expect(getOvertimePeriods).toHaveBeenLastCalledWith({ page: 1, pageSize: 10, from: '2030-01-01', to: '2030-01-31', status: 'COMPLETED' }));
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await waitFor(() => expect(getOvertimePeriods).toHaveBeenLastCalledWith({ page: 2, pageSize: 10, from: '2030-01-01', to: '2030-01-31', status: 'COMPLETED' }));
  expect(await screen.findByText('16/01/2030')).toBeInTheDocument();
});

it('presenta estimaciones con tarifa, importe cero y ausencia de tarifa sin convertirlas en pagos', async () => {
  vi.mocked(getOvertimeEstimates).mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [
    estimateSchema.parse({ id: '00000000-0000-4000-8000-000000000401', employeeId: employee.id, workDate: '2030-01-15', status: 'COMPLETED', startedAt: '2030-01-15T18:00:00.000Z', endedAt: '2030-01-15T19:00:00.000Z', authorizedUntil: '2030-01-15T21:00:00.000Z', authorizedMinutes: 120, permissionMinutes: 0, recognizedMinutes: 60, incidents: [], currency: 'MXN', amount: '0.00', hourlyRate: '125.50' }),
    estimateSchema.parse({ id: '00000000-0000-4000-8000-000000000402', employeeId: secondEmployee.id, workDate: '2030-01-16', status: 'INCOMPLETE', startedAt: '2030-01-16T18:00:00.000Z', endedAt: null, authorizedUntil: '2030-01-16T21:00:00.000Z', authorizedMinutes: 180, permissionMinutes: 0, recognizedMinutes: 0, incidents: [], currency: 'MXN', amount: null, hourlyRate: null }),
  ] });
  renderPanel('estimates');

  const table = within(await screen.findByRole('region', { name: 'Tabla de estimates' })).getByRole('table');
  const pricedRow = within(table).getByRole('row', { name: /Ana Pérez/ });
  const noRateRow = within(table).getByRole('row', { name: /Luis Gómez/ });
  expect(within(pricedRow).getByText('125.50')).toBeInTheDocument();
  expect(within(pricedRow).getByText('0.00')).toBeInTheDocument();
  expect(within(noRateRow).getAllByText('Sin tarifa')).toHaveLength(2);
});

it('muestra error de consulta y permite recuperar los resultados', async () => {
  vi.mocked(getOvertimeBalances).mockRejectedValueOnce(new Error('Fallo temporal')).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  renderPanel('balances');
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cargar la información de horas extra.');
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  const emptyState = await screen.findByText('No se encontraron registros.');
  expect(emptyState).toHaveAttribute('role', 'status');
});
