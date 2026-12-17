import {expect,it} from 'vitest';
import {reportTypeSchema,reportFiltersSchema} from './reports.js';
it('acepta las variantes y valida filtros de fase 14',()=>{
 for(const type of ['MEALS','OVERTIME','WEEKLY_SUMMARY','OVERTIME_ESTIMATES'])expect(reportTypeSchema.parse(type)).toBe(type);
 const fixture={from:'2026-12-01',to:'2026-12-13',hasOvertime:'false',groupBy:'WEEK'};
 expect(reportFiltersSchema.parse(fixture).view).toBe('EFFECTIVE');
 expect(reportFiltersSchema.safeParse({...fixture,mealStatus:'INVALID'}).success).toBe(false);
});
