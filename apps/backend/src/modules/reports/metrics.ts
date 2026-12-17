import {Temporal} from '@js-temporal/polyfill';
import type {CalendarDay} from '@checador/contracts';
export function groupDate(date:string,group='DAY'){
 if(group!=='WEEK')return group==='MONTH'?date.slice(0,7)+'-01':date;
 const d=Temporal.PlainDate.from(date);
 return d.subtract({days:d.dayOfWeek-1}).toString();
}
export function net(start:number,end:number,excluded:number[][]){
 let cursor=start,total=0;
 for(const [a,b] of excluded.sort((x,y)=>x[0]!-y[0]!)){
  if(a===undefined||b===undefined||b<=cursor||a>=end)continue;
  total+=Math.max(0,a-cursor);
  cursor=Math.max(cursor,b);
 }
 return Math.floor((total+Math.max(0,end-cursor))/60000);
}
export function totals(rows:{calendar:CalendarDay}[]){
 const result:Record<string,number>={};
 const add=(key:string,n=1)=>{result[key]=(result[key]??0)+n};
 const balances=new Map<string,number>();
 for(const {calendar:c} of rows){
  for(const [k,v] of Object.entries(c.metrics??{})){
   if(k==='availableMinutes'){balances.set(c.employeeId,v??0);continue} if(v!==null){add(k,v);add(k+'Known')}
   else add(k+'Unknown');
  }
  add(c.category);if(c.effectiveStatus)add(c.effectiveStatus);
  if(c.isWorkday&&c.laborStatus==='ACTIVE')add('workdays');
  if(c.workerStatus)add('worker_'+c.workerStatus);
  if(c.mealStatus)add('meal_'+c.mealStatus);
  if(c.overtime)add('overtime_'+c.overtime.status);
  if(c.justificationStatus)add('coverage_'+c.justificationStatus);
  for(const incident of c.incidents??[])add('incident_'+incident.status);
  if(c.justified)add('justifications');
  if(c.authorized)add('authorized');
  add('interventions',c.interventionCount);
  for(const i of c.incidentTypes??[]){add(i);add('incidents')}
 }
 result.availableMinutes=[...balances.values()].reduce((a,b)=>a+b,0);
 return result;
}