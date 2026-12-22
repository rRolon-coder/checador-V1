import { employeeExamples, reportExamples, reportListResponseSchema, type ReportType } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listEmployees } from '../api/employees';
import { listSchedules, listZones } from '../api/employeeManagement';
import type * as ReportsApi from '../api/reports';
import { getAllReportRows, getReport } from '../api/reports';
import { generateReportExcel } from '../export/reportExcel';
import { generateReportPdf } from '../export/reportPdf';
import { ReportsPage } from './ReportsPage';

vi.mock('../api/employees', () => ({ listEmployees: vi.fn() }));
vi.mock('../api/employeeManagement', () => ({ listSchedules: vi.fn(), listZones: vi.fn() }));
vi.mock('../api/reports', async importOriginal => ({ ...await importOriginal<typeof ReportsApi>(), getReport: vi.fn(), getAllReportRows: vi.fn() }));
vi.mock('../export/reportPdf', () => ({ generateReportPdf: vi.fn() }));
vi.mock('../export/reportExcel', () => ({ generateReportExcel: vi.fn() }));

const employee = employeeExamples.summary;

function response(type: ReportType = 'ATTENDANCE') {
  return reportListResponseSchema.parse({
    page: 1, pageSize: 20, total: 1, reportType: type, view: 'EFFECTIVE', from: '2030-01-01', to: '2030-01-31',
    timezone: 'America/Mexico_City', generatedAt: '2030-01-31T18:00:00.000Z',
    items: [{ ...reportExamples.reportRow, reportType: type, rowId: `${type}:export` }],
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><ReportsPage /></QueryClientProvider>);
}

async function consult(from = '2030-01-01', to = '2030-01-31') {
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: from } });
  fireEvent.change(screen.getByLabelText('Fecha final'), { target: { value: to } });
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  expect(await screen.findByText('Ana Pérez')).toBeInTheDocument();
}

beforeEach(() => {
  vi.mocked(listEmployees).mockResolvedValue([employee]);
  vi.mocked(listSchedules).mockResolvedValue([]);
  vi.mocked(listZones).mockResolvedValue([]);
  vi.mocked(getReport).mockResolvedValue(response());
  vi.mocked(generateReportPdf).mockResolvedValue('ON_TIME_Reporte_Asistencia.pdf');
  vi.mocked(generateReportExcel).mockResolvedValue('ON_TIME_Reporte_Asistencia.xlsx');
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('abre el menú y exporta PDF con los filtros de la última consulta aplicada', async () => {
  vi.mocked(getAllReportRows).mockResolvedValue(response());
  renderPage();
  await consult();
  fireEvent.change(screen.getByLabelText('Fecha inicial'), { target: { value: '2030-02-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  expect(screen.getByRole('menu')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Descargar PDF' }));
  await waitFor(() => expect(generateReportPdf).toHaveBeenCalledTimes(1));
  expect(getAllReportRows).toHaveBeenCalledWith('ATTENDANCE', expect.objectContaining({ from: '2030-01-01', to: '2030-01-31' }), expect.any(Function));
  expect(generateReportPdf).toHaveBeenCalledWith(expect.objectContaining({ type: 'ATTENDANCE', rows: expect.any(Array), filters: expect.objectContaining({ from: '2030-01-01', to: '2030-01-31' }) }));
  expect(await screen.findByRole('status')).toHaveTextContent('Descarga iniciada');
});

it('exporta Excel desde el mismo menú y conserva el reporte consultado', async () => {
  vi.mocked(getAllReportRows).mockResolvedValue(response('PUNCTUALITY'));
  renderPage();
  await consult();
  fireEvent.click(screen.getByRole('tab', { name: 'Puntualidad' }));
  expect(screen.getByRole('button', { name: 'Extraer datos' })).toBeDisabled();
  vi.mocked(getReport).mockResolvedValue(response('PUNCTUALITY'));
  await consult('2030-01-01', '2030-01-31');
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Descargar Excel' }));
  await waitFor(() => expect(generateReportExcel).toHaveBeenCalledTimes(1));
  expect(getAllReportRows).toHaveBeenCalledWith('PUNCTUALITY', expect.any(Object), expect.any(Function));
});

it('mantiene un único estado de exportación mientras la generación sigue pendiente', async () => {
  let resolvePdf: ((filename: string) => void) | undefined;
  vi.mocked(getAllReportRows).mockResolvedValue(response());
  vi.mocked(generateReportPdf).mockReturnValue(new Promise(resolve => { resolvePdf = resolve; }));
  renderPage();
  await consult();
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Descargar PDF' }));
  expect(await screen.findByRole('button', { name: 'Preparando…' })).toBeDisabled();
  expect(generateReportPdf).toHaveBeenCalledTimes(1);
  await act(async () => {
    resolvePdf?.('ON_TIME_Reporte_Asistencia.pdf');
    await Promise.resolve();
  });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Descarga iniciada'));
  expect(screen.queryByText('Generando PDF…')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Extraer datos' })).not.toBeDisabled();
});

it('muestra el error de exportación y permite reintentar sin anunciar éxito falso', async () => {
  vi.mocked(getAllReportRows).mockRejectedValueOnce(new Error('No fue posible recuperar todos los registros.')).mockResolvedValueOnce(response());
  renderPage();
  await consult();
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Descargar Excel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible recuperar todos los registros');
  expect(screen.queryByText(/Descarga iniciada/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Descargar Excel' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Descarga iniciada');
  expect(generateReportExcel).toHaveBeenCalledTimes(1);
});
