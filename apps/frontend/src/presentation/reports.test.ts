import { reportExamples, type ReportRow, type ReportType } from '@checador/contracts';
import { expect, it } from 'vitest';
import { displayReportValue, exportCellValue, reportColumns, reportTypes } from './reports';

const row: ReportRow = { ...reportExamples.reportRow };

it('expone exactamente los nueve tipos de reporte del contrato', () => {
  expect(reportTypes.map(([type]) => type)).toEqual([
    'ATTENDANCE', 'PUNCTUALITY', 'TEMPORARY_EXITS', 'INCIDENTS', 'INTERVENTIONS', 'MEALS', 'OVERTIME', 'WEEKLY_SUMMARY', 'OVERTIME_ESTIMATES',
  ] satisfies ReportType[]);
  expect(Object.keys(reportColumns)).toHaveLength(9);
});

it('traduce estados y movimientos sin modificar el valor recibido', () => {
  expect(displayReportValue('category', 'WORKDAY_NO_RECORD')).toBe('Jornada sin registro');
  expect(displayReportValue('laborStatus', 'ACTIVE')).toBe('Activo');
  expect(displayReportValue('movementType', 'CHECK_IN')).toBe('Entrada a jornada');
  expect(displayReportValue('movementType', 'UNKNOWN_MOVEMENT')).toBe('UNKNOWN_MOVEMENT');
  const formattedDateTime = displayReportValue('effectiveAt', '2030-01-15T15:00:00.000Z', 'America/Mexico_City');
  expect(formattedDateTime).toMatch(/15\/01\/30/);
  expect(formattedDateTime).toMatch(/9:00\s*a\.m\./i);
  expect(displayReportValue('durationMinutes', 90)).toBe('90');
  expect(displayReportValue('amount', '125.50')).toBe('125.50');
});

it('distingue cero, desconocido y dato no aplicable en duraciones', () => {
  expect(displayReportValue('durationMinutes', 0, undefined, { ...row, durationKnown: true })).toBe('0');
  expect(displayReportValue('durationMinutes', null, undefined, { ...row, durationKnown: false })).toBe('Desconocida');
  expect(displayReportValue('reason', null, undefined, row)).toBe('—');
  expect(exportCellValue('durationMinutes', { ...row, durationMinutes: 0, durationKnown: true })).toEqual({ value: 0, kind: 'duration' });
  expect(exportCellValue('durationMinutes', { ...row, durationMinutes: null, durationKnown: false })).toEqual({ value: 'Desconocida', kind: 'unknown' });
});

it('conserva tipos de fecha y moneda para consumidores de presentación', () => {
  expect(exportCellValue('workDate', row).kind).toBe('date');
  expect(exportCellValue('hourlyRate', { ...row, hourlyRate: '125.50' })).toEqual({ value: 125.5, kind: 'currency' });
  expect(exportCellValue('amount', { ...row, amount: '0' })).toEqual({ value: 0, kind: 'currency' });
});
