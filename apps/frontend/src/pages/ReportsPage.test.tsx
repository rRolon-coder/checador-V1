import { employeeExamples, reportExamples, reportListResponseSchema, type ReportType } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '../api/client';
import { listEmployees } from '../api/employees';
import { listSchedules, listZones } from '../api/employeeManagement';
import type * as ReportsApi from '../api/reports';
import { getReport } from '../api/reports';
import { ReportsPage } from './ReportsPage';

vi.mock('../api/employees', () => ({ listEmployees: vi.fn() }));
vi.mock('../api/employeeManagement', () => ({ listSchedules: vi.fn(), listZones: vi.fn() }));
vi.mock('../api/reports', async importOriginal => ({
  ...await importOriginal<typeof ReportsApi>(),
  getReport: vi.fn(),
  getAllReportRows: vi.fn(),
}));

const employee = employeeExamples.summary;

function reportResponse(page = 1, total = 1, type: ReportType = 'ATTENDANCE', employeeName?: string) {
  return reportListResponseSchema.parse({
    page, pageSize: 20, total, reportType: type, view: 'EFFECTIVE', from: '2030-01-01', to: '2030-01-31',
    timezone: 'America/Mexico_City', generatedAt: '2030-01-31T18:00:00.000Z',
    items: total === 0 ? [] : [{ ...reportExamples.reportRow, rowId: `${type}:page-${page}`, reportType: type, employeeName: employeeName ?? (page === 2 ? 'Bruno López' : 'Ana Pérez') }],
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><ReportsPage /></QueryClientProvider>);
}

async function setDates(from = '2030-01-01', to = '2030-01-31') {
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: from } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: to } });
}

beforeEach(() => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(listSchedules).mockResolvedValue([]);
  vi.mocked(listZones).mockResolvedValue([]);
  vi.mocked(getReport).mockResolvedValue(reportResponse());
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('mantiene una consulta manual y conserva los resultados mientras se edita un filtro pendiente', async () => {
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
  expect(getReport).toHaveBeenCalledTimes(1);

  await setDates('2030-02-01', '2030-02-28');
  expect(getReport).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
});

it('deja que la validación nativa rechace un rango invertido sin consultar al backend', async () => {
  renderPage();
  await setDates('2030-02-01', '2030-01-31');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(screen.getByLabelText('Fecha inicial')).toBeInvalid();
  expect(screen.getByLabelText('Fecha final')).toBeInvalid();
  expect(getReport).not.toHaveBeenCalled();
});

it('aplica filtros avanzados compatibles y muestra su contador; limpiar los restablece', async () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: /Filtros avanzados/ }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Estado laboral' }));
  fireEvent.click(screen.getByRole('option', { name: 'Activo' }));
  expect(screen.getByLabelText('1 filtros avanzados activos')).toBeInTheDocument();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenCalledWith('ATTENDANCE', expect.objectContaining({ laborStatus: 'ACTIVE', from: '2030-01-01', to: '2030-01-31' })));

  fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
  expect(screen.queryByLabelText('1 filtros avanzados activos')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Fecha inicial')).toHaveValue('');
  expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument();
});

it('consulta la página siguiente conservando los filtros aplicados', async () => {
  vi.mocked(getReport).mockImplementation(async (_type, query) => reportResponse(query.page, 21));
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  await waitFor(() => expect(getReport).toHaveBeenLastCalledWith('ATTENDANCE', expect.objectContaining({ page: 2, pageSize: 20, from: '2030-01-01', to: '2030-01-31' })));
  expect(await screen.findByText('Bruno López')).toBeInTheDocument();
  expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument();
  expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
});

it('muestra un error de consulta y puede recuperarse con un nuevo rango válido', async () => {
  vi.mocked(getReport)
    .mockRejectedValueOnce(new ApiClientError(503, { requestId: 'test', code: 'UNEXPECTED_RESPONSE', message: 'Servicio no disponible' }))
    .mockResolvedValueOnce(reportResponse());
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible');
  await setDates('2030-02-01', '2030-02-28');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
});

it.each([
  [401, 'Sesión expirada'],
  [403, 'No tienes permisos para consultar este reporte'],
])('presenta el mensaje del backend para HTTP %s sin mostrar resultados', async (status, message) => {
  vi.mocked(getReport).mockRejectedValue(new ApiClientError(status, { requestId: 'test', code: status === 401 ? 'SESSION_EXPIRED' : 'ACCESS_DENIED', message }));
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument();
});

it('no inicia consultas duplicadas mientras la consulta actual sigue pendiente', async () => {
  let resolveReport: ((value: ReturnType<typeof reportResponse>) => void) | undefined;
  vi.mocked(getReport).mockReturnValue(new Promise(resolve => { resolveReport = value => resolve(value); }));
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(getReport).toHaveBeenCalledTimes(1);
  resolveReport?.(reportResponse());
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
});

it('mantiene los resultados de la consulta más reciente cuando una respuesta anterior llega tarde', async () => {
  const pending = new Map<string, (value: ReturnType<typeof reportResponse>) => void>();
  vi.mocked(getReport).mockImplementation(async (_type, query) => new Promise(resolve => { pending.set(query.from, value => resolve(value)); }));
  renderPage();
  await setDates('2030-01-01', '2030-01-31');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenCalledTimes(1));
  await setDates('2030-02-01', '2030-02-28');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenCalledTimes(2));
  pending.get('2030-02-01')?.(reportResponse(1, 1, 'ATTENDANCE', 'Consulta nueva'));
  expect(await screen.findByText('Consulta nueva')).toBeInTheDocument();
  pending.get('2030-01-01')?.(reportResponse(1, 1, 'ATTENDANCE', 'Consulta anterior'));
  await waitFor(() => expect(screen.getByText('Consulta nueva')).toBeInTheDocument());
  expect(screen.queryByText('Consulta anterior')).not.toBeInTheDocument();
});

it('reinicia la página al aplicar un filtro nuevo', async () => {
  vi.mocked(getReport).mockImplementation(async (_type, query) => reportResponse(query.page, 21));
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  await waitFor(() => expect(getReport).toHaveBeenLastCalledWith('ATTENDANCE', expect.objectContaining({ page: 2 })));
  await setDates('2030-02-01', '2030-02-28');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenLastCalledWith('ATTENDANCE', expect.objectContaining({ page: 1, from: '2030-02-01', to: '2030-02-28' })));
});

it('muestra carga y después el estado vacío de una consulta sin registros', async () => {
  let resolveReport: ((value: ReturnType<typeof reportResponse>) => void) | undefined;
  vi.mocked(getReport).mockReturnValue(new Promise(resolve => { resolveReport = value => resolve(value); }));
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Cargando reporte');
  resolveReport?.(reportResponse(1, 0));
  expect(await screen.findByText('No se encontraron registros para los filtros seleccionados.')).toBeInTheDocument();
});

it('envía el identificador del trabajador seleccionado', async () => {
  renderPage();
  fireEvent.click(screen.getByRole('combobox', { name: 'Trabajador' }));
  fireEvent.click(await screen.findByRole('option', { name: 'EMP-001 · Ana Pérez' }));
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await waitFor(() => expect(getReport).toHaveBeenCalledWith('ATTENDANCE', expect.objectContaining({ employeeId: employee.id })));
});

it('descarta los resultados aplicados al cambiar de tipo de reporte', async () => {
  renderPage();
  await setDates();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Puntualidad' }));
  expect(screen.getByRole('tab', { name: 'Puntualidad' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument();
});
