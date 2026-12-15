import { describe, expect, it } from 'vitest';

import { applyProjectionOperation, originalProjection } from './correction-projection.js';

const employeeId='00000000-0000-4000-8000-000000000101';
const interventionId='00000000-0000-4000-8000-000000000501';

describe('effective attendance projection',()=>{
  it('completes a missing day without inventing evidence',()=>{
    const base=originalProjection(employeeId,'2030-01-15',null);
    const result=applyProjectionOperation(base,{action:'COMPLETE',scope:'DAY',movements:[
      {id:'00000000-0000-4000-8000-000000000601',type:'CHECK_IN',effectiveAt:'2030-01-15T15:00:00.000Z',reason:null},
      {id:'00000000-0000-4000-8000-000000000602',type:'CHECK_OUT',effectiveAt:'2030-01-16T00:00:00.000Z',reason:null},
    ]},interventionId,'Registro omitido','America/Mexico_City');
    expect(result.status).toBe('COMPLETED');expect(result.movements.every(item=>item.originalEvidence===null)).toBe(true);
  });
  it('supports a justified absence and rejects an incoherent sequence',()=>{
    const base=originalProjection(employeeId,'2030-01-15',null);
    expect(applyProjectionOperation(base,{action:'JUSTIFY',scope:'DAY'},interventionId,'Incapacidad','America/Mexico_City').disposition).toBe('JUSTIFIED_ABSENCE');
    expect(()=>applyProjectionOperation(base,{action:'COMPLETE',scope:'DAY',movements:[{id:'00000000-0000-4000-8000-000000000603',type:'CHECK_OUT',effectiveAt:'2030-01-15T20:00:00.000Z',reason:null}]},interventionId,'Omisión','America/Mexico_City')).toThrow();
  });
});
