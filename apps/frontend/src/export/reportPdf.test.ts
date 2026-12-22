import { reportExamples, type ReportType } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { reportFilename } from '../api/reports';
import { reportColumns, reportTypes } from '../presentation/reports';
import { downloadBlob, loadLogoPng } from './reportAssets';
import { generateReportPdf } from './reportPdf';

const pdfState = vi.hoisted(() => ({
  documents: [] as Array<{ orientation: string }>,
  tables: [] as Array<Record<string, unknown>>,
}));

vi.mock('jspdf', () => {
  class FakeJsPdf {
    internal = { pageSize: { getWidth: () => 842, getHeight: () => 595 } };
    constructor(options: { orientation: string }) { pdfState.documents.push(options); }
    addImage(..._args: unknown[]) { return undefined; }
    setTextColor(..._args: unknown[]) { return undefined; }
    setFontSize(..._args: unknown[]) { return undefined; }
    text(..._args: unknown[]) { return undefined; }
    getNumberOfPages() { return 1; }
    output(_type: string) { return new Blob(['pdf']); }
  }
  return { jsPDF: FakeJsPdf };
});

vi.mock('jspdf-autotable', () => ({
  default: (_doc: unknown, options: Record<string, unknown>) => { pdfState.tables.push(options); },
}));
vi.mock('./reportAssets', () => ({ loadLogoPng: vi.fn(), downloadBlob: vi.fn() }));

const filters = { from: '2030-01-01', to: '2030-01-31', view: 'EFFECTIVE' as const };

function context(type: ReportType) {
  return {
    type,
    rows: [{ ...reportExamples.reportRow, reportType: type, rowId: `${type}:row` }],
    filters,
    timezone: 'America/Mexico_City',
    generatedAt: '2030-01-31T18:00:00.000Z',
    filterSummary: ['Trabajador: Ana Pérez'],
  };
}

afterEach(() => {
  pdfState.documents.length = 0;
  pdfState.tables.length = 0;
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it.each(reportTypes.map(([type]) => type))('genera la tabla institucional de %s con el nombre y orientación correctos', async type => {
  vi.mocked(loadLogoPng).mockResolvedValue('data:image/png;base64,logo');
  const filename = await generateReportPdf(context(type));
  const columns = reportColumns[type];
  expect(filename).toBe(reportFilename(type, filters, 'pdf'));
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), filename);
  expect(pdfState.documents[0]?.orientation).toBe(columns.length > 7 ? 'landscape' : 'portrait');
  expect(pdfState.tables[0]?.head).toBeDefined();
  expect(pdfState.tables[0]?.body).toHaveLength(1);
  expect(pdfState.tables[0]?.showHead).toBe('everyPage');
  expect(pdfState.tables[0]?.didDrawPage).toEqual(expect.any(Function));
  if (type === 'ATTENDANCE') {
    expect(pdfState.tables[0]?.body).toEqual(expect.arrayContaining([expect.arrayContaining(['Jornada sin registro'])]));
  }
});

it('no inicia la descarga si falla la carga del logo', async () => {
  vi.mocked(loadLogoPng).mockRejectedValue(new Error('logo failure'));
  await expect(generateReportPdf(context('ATTENDANCE'))).rejects.toThrow('logo failure');
  expect(downloadBlob).not.toHaveBeenCalled();
});
