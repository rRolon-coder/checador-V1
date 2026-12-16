import {expect,it} from 'vitest';
import {assertStart,calculateMeal} from './meal.js';
import {summarize} from '../schedules/weekly.js';
const date=(time:string)=>new Date('2030-01-01T'+time+':00Z');
const w={start:date('14:00'),end:date('15:00'),tolerance:5};
const move=(type:string,time:string)=>({type,effectiveAt:date(time).toISOString()});
const entry=move('CHECK_IN','09:00'),exit=move('CHECK_OUT','18:00'),meal=move('MEAL_START','14:30');
it('respeta la ventana fija y la unicidad',()=>{
 expect(()=>assertStart(w,+date('13:59'),false)).toThrow();
 assertStart(w,+w.start,false);
 expect(()=>assertStart(w,+w.end,false)).toThrow();
 expect(()=>assertStart(w,+w.start,true)).toThrow();
});
it('descuenta el periodo completo aunque se regrese antes',()=>{
 expect(calculateMeal(w,[entry,meal,move('MEAL_END','14:45'),exit],true)).toMatchObject({actualMinutes:15,deductibleMinutes:60,netMinutes:480,incidents:[]});
});
it('distingue tolerancia de retraso',()=>{
 for(const time of ['15:05','15:06'])expect(calculateMeal(w,[entry,meal,move('MEAL_END',time),exit],true).incidents).toEqual(time==='15:05'?[]:['MEAL_RETURN_LATE']);
});
it('detecta omisiones y coincidencia parcial',()=>{
 expect(calculateMeal(w,[entry,exit],true).incidents).toContain('MEAL_NOT_TAKEN');
 expect(calculateMeal(w,[entry,meal,move('CHECK_OUT','14:45')],true)).toMatchObject({incidents:['MEAL_PARTIAL_OVERLAP','MEAL_RETURN_MISSING'],deductibleMinutes:null,netMinutes:null});
 expect(calculateMeal(w,[entry,meal],true)).toMatchObject({actualMinutes:null,grossMinutes:null});
 expect(calculateMeal(w,[move('CHECK_IN','15:00'),exit],true)).toMatchObject({deductibleMinutes:0,incidents:[]});
});
it('evita descontar dos veces el permiso',()=>{
 expect(calculateMeal(w,[entry,move('TEMPORARY_EXIT','13:30'),move('TEMPORARY_RETURN','14:30'),exit],true).netMinutes).toBe(450);
});
it('calcula descansos y máximo exacto',()=>{
 const days=[1,2,3,4,5,6].map(weekday=>({weekday,isWorkday:true,startTime:'09:00',endTime:'18:00',mealStartTime:'14:00',mealEndTime:'15:00'}));
 const week=[...days,{weekday:7,isWorkday:false,startTime:null,endTime:null}];
 expect(summarize(week,2880)).toMatchObject({restWeekdays:[7],weeklyOrdinaryMinutes:2880,exceedsWeeklyLimit:false});
 expect(summarize(week,2879).exceedsWeeklyLimit).toBe(true);
 days[0]!.mealEndTime='18:01';
 expect(()=>summarize(week,2880)).toThrow();
});