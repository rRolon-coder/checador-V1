import type { ReportFilters, ReportRow, ReportType } from '@checador/contracts';
import { reportColumnLabels, reportColumns, reportTitle, exportCellValue, formatReportPeriod } from '../presentation/reports';
import { reportFilename } from '../api/reports';
import { downloadBlob, loadLogoPng } from './reportAssets';

export type ReportExportContext = {
  type: ReportType;
  rows: ReportRow[];
  filters: ReportFilters;
  timezone: string;
  generatedAt: string;
  filterSummary: string[];
};

function safeExcelText(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function excelColumnName(index: number): string {
  let name = '';
  let current = index;
  while (current > 0) {
    const remainder = (current - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    current = Math.floor((current - 1) / 26);
  }
  return name;
}

export async function generateReportExcel(context: ReportExportContext): Promise<string> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ON TIME';
  workbook.created = new Date(context.generatedAt);
  const sheet = workbook.addWorksheet(reportTitle(context.type), { views: [{ showGridLines: false }] });
  const columns = reportColumns[context.type];
  const headers = columns.map((column) => reportColumnLabels[column] ?? column);
  const logo = await loadLogoPng();
  const imageId = workbook.addImage({ base64: logo, extension: 'png' });
  sheet.addImage(imageId, 'A1:C3');
  sheet.mergeCells(4, 1, 4, Math.max(1, headers.length));
  sheet.getCell('A4').value = `Reporte de ${reportTitle(context.type)}`;
  sheet.getCell('A4').font = { name: 'Poppins', size: 16, bold: true, color: { argb: 'FF2E4BA9' } };
  sheet.mergeCells(5, 1, 5, Math.max(1, headers.length));
  sheet.getCell('A5').value = `Periodo: ${formatReportPeriod(context.filters)} · Generado: ${new Date(context.generatedAt).toLocaleString('es-MX')}`;
  sheet.getCell('A5').font = { name: 'Poppins', size: 10, color: { argb: 'FF5F6F86' } };
  sheet.mergeCells(6, 1, 6, Math.max(1, headers.length));
  sheet.getCell('A6').value = `Filtros: ${context.filterSummary.length ? context.filterSummary.join(' · ') : 'Sin filtros adicionales'} · ${context.rows.length} resultados`;
  sheet.getCell('A6').font = { name: 'Poppins', size: 10, color: { argb: 'FF5F6F86' } };

  const headerRow = sheet.getRow(8);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: 'Poppins', bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E4BA9' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  headerRow.height = 28;

  context.rows.forEach((row, rowIndex) => {
    const output = sheet.addRow(columns.map((column) => exportCellValue(column, row, context.timezone).value));
    output.eachCell((cell, columnNumber) => {
      const column = columns[columnNumber - 1];
      if (column === undefined) throw new Error('La estructura de columnas del reporte no es consistente. No se generó el archivo.');
      const kind = exportCellValue(column, row, context.timezone).kind;
      cell.font = { name: 'Poppins', size: 10, color: { argb: 'FF253858' } };
      cell.alignment = { vertical: 'top', wrapText: true };
      if (rowIndex % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F5F7' } };
      if (kind === 'date') cell.numFmt = column === 'workDate' || column === 'weekStart' ? 'dd/mm/yyyy' : 'dd/mm/yyyy hh:mm';
      if (kind === 'duration') cell.numFmt = '[h]:mm';
      if (kind === 'currency') cell.numFmt = '$#,##0.00';
      if (typeof cell.value === 'string') cell.value = safeExcelText(cell.value);
    });
  });
  const lastColumn = excelColumnName(headers.length);
  sheet.autoFilter = { from: 'A8', to: `${lastColumn}8` };
  sheet.views = [{ state: 'frozen', ySplit: 8, showGridLines: false }];
  columns.forEach((column, index) => {
    const header = headers[index];
    if (header === undefined) throw new Error('La estructura de encabezados del reporte no es consistente. No se generó el archivo.');
    const values = [header, ...context.rows.map((row) => String(exportCellValue(column, row, context.timezone).value ?? ''))];
    sheet.getColumn(index + 1).width = Math.min(42, Math.max(13, Math.max(...values.map((value) => value.length)) + 2));
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const filename = reportFilename(context.type, context.filters, 'xlsx');
  downloadBlob(new Blob([buffer as unknown as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
  return filename;
}
