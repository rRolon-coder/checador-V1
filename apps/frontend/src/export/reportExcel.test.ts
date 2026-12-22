import { reportExamples, type ReportRow, type ReportType } from '@checador/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportFilename } from '../api/reports';
import { reportColumns, reportTypes } from '../presentation/reports';
import { downloadBlob, loadLogoPng } from './reportAssets';
import { generateReportExcel, type ReportExportContext } from './reportExcel';

vi.mock('./reportAssets', () => ({ loadLogoPng: vi.fn(), downloadBlob: vi.fn() }));

const filters = { from: '2030-01-01', to: '2030-01-31', view: 'EFFECTIVE' as const };
const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function row(overrides: Partial<ReportRow> = {}): ReportRow {
  return { ...reportExamples.reportRow, reportType: 'OVERTIME_ESTIMATES', rowId: 'excel:row-1', ...overrides };
}

function context(rows: ReportRow[] = [row()]): ReportExportContext {
  return { type: 'OVERTIME_ESTIMATES' as const, rows, filters, timezone: 'America/Mexico_City', generatedAt: '2030-01-31T18:00:00.000Z', filterSummary: ['Trabajador: Ana Pérez'] };
}

function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('No fue posible leer el archivo XLSX.'));
    reader.onabort = () => reject(new Error('La lectura del archivo XLSX fue cancelada.'));
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error('La lectura del archivo XLSX no produjo un ArrayBuffer válido.'));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsArrayBuffer(blob);
  });
}

function excelSerialDays(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value instanceof Date) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    return (value.getTime() - excelEpoch) / 86_400_000;
  }
  throw new Error('La duración deserializada no es un valor Excel válido.');
}

async function readWorkbook() {
  const ExcelJS = await import('exceljs');
  const blob = vi.mocked(downloadBlob).mock.calls[0]?.[0];
  if (!(blob instanceof Blob)) throw new Error('No se generó un Blob de Excel.');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await readBlobAsArrayBuffer(blob));
  return workbook;
}

describe('generateReportExcel', () => {
  beforeEach(() => { vi.mocked(loadLogoPng).mockResolvedValue(logo); });
  afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

  it('genera un XLSX legible con encabezados, filtros, formatos y protección de fórmulas', async () => {
    const dangerousText = '=HYPERLINK("https://example.test")';
    await generateReportExcel(context([
      row({ employeeNumber: '+001', employeeName: dangerousText, durationMinutes: 1500, hourlyRate: '125.50', amount: '-12.50' }),
      row({ rowId: 'excel:unknown', durationMinutes: null, durationKnown: false }),
      row({ rowId: 'excel:zero', durationMinutes: 0, durationKnown: true }),
    ]));
    const workbook = await readWorkbook();
    const sheet = workbook.getWorksheet('Estimaciones de horas extra');
    expect(sheet).toBeDefined();
    expect(sheet?.getRow(8).values).toEqual([undefined, 'Fecha', 'Número', 'Trabajador', 'Estado de horas extra', 'Inicio', 'Fin', 'Duración (min)', 'Tarifa por hora', 'Importe']);
    expect(sheet?.getCell('B9').value).toBe("'+001");
    expect(sheet?.getCell('C9').value).toBe(`'${dangerousText}`);
    expect(excelSerialDays(sheet?.getCell('G9').value)).toBeCloseTo(1500 / 1440);
    expect(sheet?.getCell('G9').numFmt).toBe('[h]:mm');
    expect(sheet?.getCell('H9').value).toBe(125.5);
    expect(sheet?.getCell('H9').numFmt).toBe('$#,##0.00');
    expect(sheet?.getCell('I9').value).toBe(-12.5);
    expect(sheet?.getCell('I9').numFmt).toBe('$#,##0.00');
    expect(sheet?.getCell('G10').value).toBe('Desconocida');
    expect(excelSerialDays(sheet?.getCell('G11').value)).toBe(0);
    expect(sheet?.autoFilter).toBe('A8:I8');
    const frozenView = sheet?.views[0];
    if (frozenView === undefined || frozenView.state !== 'frozen' || !('ySplit' in frozenView) || typeof frozenView.ySplit !== 'number') {
      throw new Error('El encabezado del XLSX no quedó congelado en la fila esperada.');
    }
    expect(frozenView.ySplit).toBe(8);
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), reportFilename('OVERTIME_ESTIMATES', filters, 'xlsx'));
  });

  it.each(reportTypes.map(([type]) => type))('conserva el tipo %s y el nombre descriptivo del archivo', async (type: ReportType) => {
    await generateReportExcel({ ...context([row({ reportType: type, rowId: `${type}:excel` })]), type });
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), reportFilename(type, filters, 'xlsx'));
    expect(reportColumns[type].length).toBeGreaterThan(0);
  });
});
