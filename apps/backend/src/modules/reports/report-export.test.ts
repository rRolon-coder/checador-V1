import { reportExamples, reportTypeSchema } from '@checador/contracts';
import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { createExcelReport } from './report-export.js';

const date = '2030-01-15';
const filters = { from: date, to: date, view: 'EFFECTIVE' } as const;
const at = date + 'T18:00:00.000Z';

it.each(reportTypeSchema.options)('exporta texto literal y duraciones en %s', async reportType => {
  const rows = ['=1+2', '+123', '-003', '@nombre', '\t=1', '  +1', 'ñ\n@Ana'].map(text => ({
    ...reportExamples.reportRow, reportType, employeeNumber: text, employeeName: text,
    scheduleName: text, reason: text, metrics: { ordinaryMinutes: 1500 },
    ...(reportType === 'OVERTIME_ESTIMATES' ? {amount: '166.67'} : {}),
  }));
  const zip = await JSZip.loadAsync(await createExcelReport(reportType, filters, rows, at));
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  const strings = await zip.file('xl/sharedStrings.xml')!.async('string');
  const styles = await zip.file('xl/styles.xml')!.async('string');
  expect(sheet).not.toMatch(/<(?:f|hyperlink)\b/);
  expect(sheet).toContain('state="frozen"');
  expect(sheet).toContain('<autoFilter');
  expect(sheet).toContain('<mergeCells');
  expect(sheet.match(/<row\b/g)).toHaveLength(rows.length + 4);
  expect(styles).toMatch(/\[h\]:mm|numFmtId="46"/);
  expect(sheet).toContain('<v>' + 1500 / 1440 + '</v>');
  for (const row of rows) expect(strings).toContain(row.employeeName);
  expect(strings.includes('166.67')).toBe(reportType === 'OVERTIME_ESTIMATES');
  for (const path of Object.keys(zip.files)) {
    expect(path).not.toMatch(/externalLinks|vbaProject|xl\/media/);
    if (path.endsWith('.rels')) expect(await zip.file(path)!.async('string')).not.toContain('TargetMode="External"');
  }
});
