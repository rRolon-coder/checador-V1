import {weeklyDaysSchema,type ScheduleDay} from '@checador/contracts';
import type {Pool,PoolClient} from 'pg';
import {ApiError} from '../../shared/errors.js';

function minutes(time:string){return Number(time.slice(0,2))*60+Number(time.slice(3,5))}
export function summarize(days:unknown,weeklyLimitMinutes:number){
 let weeklyGrossMinutes=0,weeklyMealMinutes=0;
 const restWeekdays:number[]=[];
 for(const d of weeklyDaysSchema.parse(days)){
  if(!d.isWorkday){restWeekdays.push(d.weekday);continue}
  weeklyGrossMinutes+=minutes(d.endTime)-minutes(d.startTime);
  if(d.mealStartTime&&d.mealEndTime)weeklyMealMinutes+=minutes(d.mealEndTime)-minutes(d.mealStartTime);
 }
 const weeklyOrdinaryMinutes=weeklyGrossMinutes-weeklyMealMinutes;
 return {restWeekdays:restWeekdays.sort(),restDayCount:restWeekdays.length,workdayCount:7-restWeekdays.length,weeklyGrossMinutes,weeklyMealMinutes,weeklyOrdinaryMinutes,weeklyLimitMinutes,exceedsWeeklyLimit:weeklyOrdinaryMinutes>weeklyLimitMinutes};
}
export async function limitAt(db:Pool|PoolClient,date:string){
 return (await db.query<{n:number|null}>('select weekly_ordinary_limit_minutes n from settings_versions where effective_from_date<=$1 order by effective_from_date desc,version desc limit 1',[date])).rows[0]?.n??2880;
}
export async function validateSchedules(db:PoolClient,date:string,limit:number,scheduleId?:string){
 const versions=await db.query<{id:string;name:string;enabled:boolean;days:ScheduleDay[]}>(`select distinct on(schedule_id) schedule_id id,name,enabled,content->'days' days from schedule_versions where effective_from_date<=$1 and ($2::uuid is null or schedule_id=$2) order by schedule_id,effective_from_date desc,version desc`,[date,scheduleId??null]);
 if(scheduleId&&!versions.rows[0]?.enabled)throw new ApiError(409,'SCHEDULE_DISABLED','Horario no disponible.');
 const conflicts=versions.rows.filter(v=>v.enabled).flatMap(v=>{
  const summary=summarize(v.days,limit);
  return summary.exceedsWeeklyLimit?[{id:v.id,name:v.name,...summary,excessMinutes:summary.weeklyOrdinaryMinutes-limit}]:[];
 });
 if(conflicts.length)throw new ApiError(409,'WEEKLY_ORDINARY_LIMIT_EXCEEDED','Hay horarios que exceden el límite semanal.',conflicts);
}
