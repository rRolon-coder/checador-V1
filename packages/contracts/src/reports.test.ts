import { describe,expect,it } from 'vitest';

import {
  dashboardStatisticsQuerySchema,
  reportExportQuerySchema,
  reportRowSchema,
  reportExamples,
} from './reports.js';

describe('phase 7 report contracts',()=>{
  it('accepts explicit historical ranges and defaults to the effective view',()=>{
    expect(dashboardStatisticsQuerySchema.parse({from:'2030-01-01',to:'2030-01-31'}).view).toBe('EFFECTIVE');
    expect(()=>dashboardStatisticsQuerySchema.parse({from:'2030-02-01',to:'2030-01-01'})).toThrow();
  });

  it('validates binary export format and stable report rows',()=>{
    expect(reportExportQuerySchema.parse({from:'2030-01-01',to:'2030-01-31',format:'xlsx'}).format).toBe('xlsx');
    expect(()=>reportExportQuerySchema.parse({from:'2030-01-01',to:'2030-01-31',format:'csv'})).toThrow();
    expect(reportRowSchema.parse({rowId:'calendar:1',reportType:'ATTENDANCE',...reportExamples.calendar,workDate:reportExamples.calendar.localDate,employeeName:reportExamples.calendar.employeeName,laborStatus:'ACTIVE',zoneId:null,dayStatus:null,category:'WORKDAY_NO_RECORD',movementType:null,classification:null,effectiveAt:null,endAt:null,durationMinutes:null,temporaryDurationMinutes:null,durationWithoutTemporaryMinutes:null,durationKnown:false,origin:null,interventionAction:null,reason:null,actorUserId:null,actorName:null,hasInterventions:false})).toBeDefined();
  });
});
