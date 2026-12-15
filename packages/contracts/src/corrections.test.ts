import { describe, expect, it } from 'vitest';

import {
  completeAttendanceRequestSchema,
  correctAttendanceRequestSchema,
  invalidateAttendanceRequestSchema,
  justifyAttendanceRequestSchema,
} from './corrections.js';

const base={employeeId:'00000000-0000-4000-8000-000000000101',workDate:'2030-01-15',reason:'Incidencia documentada',expectedRevision:0};

describe('attendance correction contracts',()=>{
  it('accepts the four administrative operations',()=>{
    expect(justifyAttendanceRequestSchema.parse({...base,scope:'DAY'}).scope).toBe('DAY');
    expect(completeAttendanceRequestSchema.parse({...base,scope:'DAY',movements:[{type:'CHECK_IN',effectiveAt:'2030-01-15T15:00:00.000Z'},{type:'CHECK_OUT',effectiveAt:'2030-01-16T00:00:00.000Z'}]}).movements).toHaveLength(2);
    expect(correctAttendanceRequestSchema.parse({...base,movementId:'00000000-0000-4000-8000-000000000402',changes:{effectiveAt:'2030-01-15T15:05:00.000Z'}}).changes.effectiveAt).toBeDefined();
    expect(invalidateAttendanceRequestSchema.parse({...base,scope:'MOVEMENT',movementId:'00000000-0000-4000-8000-000000000402'}).scope).toBe('MOVEMENT');
  });
  it('rejects ambiguous targets and temporary exits without a reason',()=>{
    expect(()=>justifyAttendanceRequestSchema.parse({...base,scope:'MOVEMENT'})).toThrow();
    expect(()=>invalidateAttendanceRequestSchema.parse({...base,scope:'DAY',movementId:'00000000-0000-4000-8000-000000000402'})).toThrow();
    expect(()=>completeAttendanceRequestSchema.parse({...base,scope:'MOVEMENT',movements:[{type:'TEMPORARY_EXIT',effectiveAt:'2030-01-15T18:00:00.000Z'}]})).toThrow();
  });
});
