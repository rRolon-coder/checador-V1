import {it,expect} from 'vitest';
import {duration,money} from './service.js';
import {nextAttendanceState} from '../attendance/attendance-rules.js';
import {overtimeSettingsSchema,overtimeDefaults,rateInputSchema} from '@checador/contracts';
const move=(type:string,minutes:number)=>({type,effectiveAt:new Date(minutes*60000).toISOString()});
it('descuenta permisos sin extender el límite y trunca una sola vez',()=>{
 expect(duration([move('TEMPORARY_EXIT',10),move('TEMPORARY_RETURN',40)],0,240*60000)).toEqual({permissionMinutes:30,recognizedMinutes:210,missing:false});
 expect(duration([move('TEMPORARY_EXIT',35.5)],0,40*60000)).toMatchObject({missing:true,recognizedMinutes:35});
});
it('calcula centavos sin redondear la tarifa por minuto',()=>{
 expect(money(10000,50)).toBe('83.33');
 expect(money(1,30)).toBe('0.01');
});
it('exige trabajo activo y configuración válida',()=>{
 expect(nextAttendanceState('WORKING','OVERTIME_START')).toBe('WORKING');
 for(const state of ['ON_MEAL','ON_PERMISSION','OUTSIDE'] as const)expect(()=>nextAttendanceState(state,'OVERTIME_START')).toThrow();
 expect(()=>overtimeSettingsSchema.parse({...overtimeDefaults,overtimeStartWindowMinutes:61})).toThrow();
 expect(()=>rateInputSchema.parse({hourlyRate:'0.00',currency:'MXN'})).toThrow();
});
