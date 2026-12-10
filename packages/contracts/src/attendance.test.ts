import { describe, expect, it } from 'vitest';

import { attendanceDayListQuerySchema, attendanceStateSchema } from './attendance.js';

describe('contratos de asistencia', () => {
  it('valida filtros paginados y rechaza intervalos invertidos', () => {
    expect(attendanceDayListQuerySchema.parse({ page: '2', pageSize: '10' })).toMatchObject({ page: 2, pageSize: 10 });
    expect(() => attendanceDayListQuerySchema.parse({ from: '2030-02-01', to: '2030-01-01' })).toThrow();
  });

  it('valida el estado consultable por el cliente', () => {
    expect(attendanceStateSchema.parse({
      employeeId: '00000000-0000-4000-8000-000000000101', workDate: '2030-01-15', dayId: null,
      dayStatus: null, operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'],
    }).availableMovements).toEqual(['CHECK_IN']);
  });
});
