import type { ReportFilters, ReportRow, ReportType } from '@checador/contracts';
import type { jsPDF } from 'jspdf';
import { reportColumnLabels, reportColumns, reportTitle, displayReportValue, formatReportPeriod } from '../presentation/reports';
import { reportFilename } from '../api/reports';
import { downloadBlob, loadLogoPng } from './reportAssets';

export type PdfExportContext = {
  type: ReportType;
  rows: ReportRow[];
  filters: ReportFilters;
  timezone: string;
  generatedAt: string;
  filterSummary: string[];
};

type AutoTable = (doc: jsPDF, options: Record<string, unknown>) => void;

export async function generateReportPdf(context: PdfExportContext): Promise<string> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = ((autoTableModule as unknown as { default?: AutoTable; autoTable?: AutoTable }).default ?? (autoTableModule as unknown as { autoTable: AutoTable }).autoTable);
  const columns = reportColumns[context.type];
  const landscape = columns.length > 7;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logo = await loadLogoPng();
  const margin = 34;
  doc.addImage(logo, 'PNG', margin, 22, 113.5, 34.5);
  doc.setTextColor('#2E4BA9');
  doc.setFontSize(16);
  doc.text(`Reporte de ${reportTitle(context.type)}`, margin, 78);
  doc.setTextColor('#5F6F86');
  doc.setFontSize(9);
  doc.text(`Periodo: ${formatReportPeriod(context.filters)} · Generado: ${new Date(context.generatedAt).toLocaleString('es-MX')}`, margin, 94);
  doc.text(`Filtros: ${context.filterSummary.length ? context.filterSummary.join(' · ') : 'Sin filtros adicionales'} · ${context.rows.length} resultados`, margin, 108, { maxWidth: pageWidth - margin * 2 });
  const head = [columns.map((column) => reportColumnLabels[column] ?? column)];
  const body = context.rows.map((row) => columns.map((column) => displayReportValue(column, row[column as keyof ReportRow], context.timezone, row)));
  autoTable(doc, {
    head,
    body,
    startY: 124,
    margin: { left: margin, right: margin, top: 124, bottom: 30 },
    theme: 'grid',
    tableWidth: 'auto',
    showHead: 'everyPage',
    styles: { font: 'helvetica', fontSize: columns.length > 8 ? 6.5 : 7.5, cellPadding: 4, overflow: 'linebreak', textColor: [37, 56, 88] },
    headStyles: { fillColor: [46, 75, 169], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [243, 245, 247] },
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.setTextColor('#5F6F86');
      doc.text(`ON TIME · Página ${doc.getNumberOfPages()}`, pageWidth - margin, pageHeight - 16, { align: 'right' });
    },
  });
  const filename = reportFilename(context.type, context.filters, 'pdf');
  downloadBlob(doc.output('blob'), filename);
  return filename;
}
