import {mealSchema} from '@checador/contracts';
import type {Pool,PoolClient} from 'pg';
import {ApiError} from '../../shared/errors.js';

type Move={type:string;effectiveAt:string;includedInEffective?:boolean};
type Window={start:Date|null;end:Date|null;tolerance:number};
export async function mealWindow(db:Pool|PoolClient,id:string,date:string):Promise<Window>{
 const result=await db.query<Window>(`with day as(select * from attendance_days where employee_id=$1 and work_date=$2),
 assignment as(select schedule_id from employee_schedule_assignments where employee_id=$1 and effective_from_date<=$2 order by effective_from_date desc,recorded_at desc,id desc limit 1),
 version as(select id,enabled from schedule_versions where schedule_id=(select schedule_id from assignment) and effective_from_date<=$2 order by effective_from_date desc,version desc limit 1)
 select ($2::date+d.meal_start_time) at time zone i.timezone as start,
 ($2::date+d.meal_end_time) at time zone i.timezone as end,
 coalesce(s.meal_return_tolerance_minutes,0) tolerance from installation i
 left join schedule_version_days d on d.version_id=coalesce((select schedule_version_id from day),(select id from version where enabled)) and d.weekday=extract(isodow from $2::date)
 left join settings_versions s on s.id=coalesce((select settings_version_id from day),(select id from settings_versions where effective_from_date<=$2 order by effective_from_date desc,version desc limit 1))`,[id,date]);
 return result.rows[0]!;
}
export function assertStart(w:Window,time:number,already:boolean){
 if(!w.start||!w.end)throw new ApiError(409,'MEAL_NOT_SCHEDULED','No hay comida programada.');
 if(already)throw new ApiError(409,'MEAL_ALREADY_REGISTERED','Ya se registró la comida.');
 if(time<+w.start)throw new ApiError(409,'MEAL_NOT_STARTED_YET','Todavía no comienza la comida.');
 if(time>=+w.end)throw new ApiError(409,'MEAL_WINDOW_EXPIRED','Terminó el horario de comida.');
}
export function calculateMeal(w:Window,all:Move[],closed:boolean,now=Date.now()){
 const moves=all.filter(m=>m.includedInEffective!==false);
 const at=(type:string)=>moves.find(m=>m.type===type)?.effectiveAt;
 const t=(type:string)=>Date.parse(at(type)??'');
 const entry=t('CHECK_IN'),exit=t('CHECK_OUT'),start=t('MEAL_START'),end=t('MEAL_END');
 const a=w.start?.getTime()??NaN,b=w.end?.getTime()??NaN;
 const incidents:string[]=[];
 const known=Number.isFinite(exit-entry);
 const full=entry<=a&&exit>=b;
 const overlaps=entry<b&&exit>a;
 const partial=known&&overlaps&&!full;
 if(partial)incidents.push('MEAL_PARTIAL_OVERLAP');
 if(entry<b&&!at('MEAL_START')&&(known?overlaps:now>=b))incidents.push('MEAL_NOT_TAKEN');
 if(closed&&at('MEAL_START')&&!at('MEAL_END'))incidents.push('MEAL_RETURN_MISSING');
 const late=Number.isFinite(end-b)?Math.max(0,(end-b)/60000):null;
 if(late!==null&&late>w.tolerance)incidents.push('MEAL_RETURN_LATE');
 const scheduledMinutes=(b-a)/60000||0;
 const deductibleMinutes=partial||!known?null:full?scheduledMinutes:0;
 let permission=0,intersection=0;
 for(const [i,m] of moves.entries()){
  if(m.type!=='TEMPORARY_EXIT')continue;
  const next=moves[i+1];
  if(next?.type!=='TEMPORARY_RETURN'){permission=NaN;break}
  const x=Date.parse(m.effectiveAt),y=Date.parse(next.effectiveAt);
  permission+=y-x;
  if(full)intersection+=Math.max(0,Math.min(y,b)-Math.max(x,a));
 }
 return mealSchema.parse({scheduled:!!w.start,scheduledStartAt:w.start?.toISOString()??null,scheduledEndAt:w.end?.toISOString()??null,
 startedAt:at('MEAL_START')??null,returnedAt:at('MEAL_END')??null,scheduledMinutes,returnToleranceMinutes:w.tolerance,
 actualMinutes:Number.isFinite(end-start)?(end-start)/60000:null,deductibleMinutes,lateMinutes:late,excessMinutes:late===null?null:Math.max(0,late-w.tolerance),
 grossMinutes:known?(exit-entry)/60000:null,permissionMinutes:Number.isFinite(permission)?permission/60000:null,
 netMinutes:deductibleMinutes===null||!Number.isFinite(permission)?null:(exit-entry-permission+intersection)/60000-deductibleMinutes,incidents});
}
