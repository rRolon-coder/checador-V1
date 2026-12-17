import {Temporal} from '@js-temporal/polyfill';
import {overtimeBalanceSchema,overtimeDefaults,overtimeSettingsSchema,periodSchema} from '@checador/contracts';
import {getInstallationTimezone,type DatabaseConnection as DB} from '../phase3/historical.js';
import {ApiError} from '../../shared/errors.js';

type Move={type:string;effectiveAt:string;includedInEffective?:boolean};
export function duration(moves:Move[],start:number,end:number){
 let paused=0,away:number|undefined;
 for(const m of moves){
  const t=Date.parse(m.effectiveAt);
  if(t<start||t>end||m.includedInEffective===false)continue;
  if(m.type==='TEMPORARY_EXIT')away=t;
  if(m.type==='TEMPORARY_RETURN'&&away!==undefined){paused+=t-away;away=undefined}
 }
 if(away!==undefined)paused+=end-away;
 return {permissionMinutes:Math.floor(paused/60000),recognizedMinutes:Math.max(0,Math.floor((end-start-paused)/60000)),missing:away!==undefined};
}
export function money(cents:number,minutes=60){
 const n=Math.floor((cents*minutes+30)/60);
 return Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');
}
type Row={id:string;employee_id:string;date:string;original:Move[];effective:Move[]|null;authorized_minutes:number|null;authorized_until:Date|null;status:string|null;ended_at:Date|null;authorized:boolean;rate_id:string|null;weekly:number|null;midnight:Date};
export async function periods(db:DB,employee?:string,from?:string,to?:string,now=new Date(),original=false){
 const rows=(await db.query<Row>(`with dates as (
 select employee_id,work_date from attendance_days union select employee_id,work_date from attendance_effective_projections)
 select coalesce(p.id,e.latest_intervention_id) id,k.employee_id,k.work_date::text date,p.authorized_minutes,p.authorized_until,p.status,p.ended_at,
 (k.work_date+1)::timestamp at time zone i.timezone midnight,
 (select jsonb_agg(jsonb_build_object('type',movement_type,'effectiveAt',effective_at) order by effective_at,recorded_at) from attendance_movements where attendance_day_id=d.id) original,
 case when e.projection->>'disposition'='INVALIDATED' then '[]'::jsonb else e.projection->'movements' end effective,
 coalesce(p.rate_version_id,(select id from overtime_rate_versions where effective_from_date<=k.work_date order by effective_from_date desc limit 1)) rate_id,
 (select enabled from employee_overtime_authorization_versions where employee_id=k.employee_id and effective_from<=coalesce(p.started_at,d.scheduled_end_at,k.work_date::timestamp at time zone i.timezone) order by effective_from desc,recorded_at desc limit 1) authorized,
 (select (content->>'weeklyOvertimeLimitMinutes')::int from settings_versions where effective_from_date<=k.work_date order by effective_from_date desc limit 1) weekly
 from dates k cross join installation i left join attendance_days d on d.employee_id=k.employee_id and d.work_date=k.work_date
 left join attendance_effective_projections e on e.employee_id=k.employee_id and e.work_date=k.work_date
 left join attendance_overtime_periods p on p.attendance_day_id=d.id
 where ($1::uuid is null or k.employee_id=$1) and ($2::date is null or k.work_date>=date_trunc('week',$2::timestamp)::date)
 and ($3::date is null or k.work_date<=$3) and (p.id is not null or e.projection is not null) order by k.work_date,k.employee_id`,[employee??null,from??null,to??null])).rows;
 const sums=new Map<string,number>();
 return rows.flatMap(r=>{
  const moves=((original?null:r.effective)??r.original??[]).filter(m=>m.includedInEffective!==false);
  const start=moves.find(m=>m.type==='OVERTIME_START');
  if(!start)return [];
  const date=Temporal.PlainDate.from(r.date);
  const key=r.employee_id+date.subtract({days:date.dayOfWeek-1}).toString();
  const time=Date.parse(start.effectiveAt);
  const limit=Math.min(+r.midnight,time+(r.authorized_minutes??240)*60000,r.authorized_until?.getTime()??Infinity);
  const exit=moves.find(m=>m.type==='CHECK_OUT');
  const end=exit?Date.parse(exit.effectiveAt):r.status==='AUTO_CLOSED'?+r.ended_at!:null;
  const incomplete=!end&&r.status!=='ACTIVE';
  const result=duration(moves,time,incomplete?time:Math.min(end??+now,limit));
  const sum=(sums.get(key)??0)+result.recognizedMinutes;
  sums.set(key,sum);
  const incidents:string[]=[];
  if(incomplete)incidents.push('OVERTIME_EXIT_MISSING');
  if(!exit&&r.status==='AUTO_CLOSED')incidents.push('OVERTIME_AUTO_CLOSED');
  if(result.missing&&end)incidents.push('OVERTIME_RETURN_MISSING');
  if(sum>(r.weekly??0))incidents.push('OVERTIME_WEEKLY_EXCESS');
  if(!r.authorized||!r.rate_id||end!==null&&end>limit||time>=limit)incidents.push('OVERTIME_AUTHORIZATION_CONFLICT');
  if(from&&r.date<from)return [];
  return [{rateId:r.rate_id,...periodSchema.parse({id:r.id,employeeId:r.employee_id,workDate:r.date,status:exit?'COMPLETED':end?'AUTO_CLOSED':incomplete?'INCOMPLETE':'ACTIVE',startedAt:new Date(time).toISOString(),endedAt:end?new Date(end).toISOString():null,authorizedUntil:new Date(limit).toISOString(),authorizedMinutes:r.authorized_minutes??240,...result,incidents})}];
 }).reverse();
}

type Info={content:unknown;enabled:boolean;authorization:string;hash:string;rate:string;commitment:string;active:boolean;scheduled_end_at:Date|null;status:string;operational_state:string;cutoff_at:Date;id:string};
export async function balance(db:DB,id:string,at=new Date()){
 const zone=await getInstallationTimezone(db);
 const date=Temporal.Instant.from(at.toISOString()).toZonedDateTimeISO(zone).toPlainDate();
 const monday=date.subtract({days:date.dayOfWeek-1});
 const midnight=date.add({days:1}).toZonedDateTime(zone).epochMilliseconds;
 const d=(await db.query<Info>(`select d.id,d.scheduled_end_at,d.status,d.operational_state,d.cutoff_at,s.content,a.enabled,a.id authorization,a.content_hash hash,r.id rate,r.commitment,
 (select status='ACTIVE' from employee_status_versions where employee_id=e.id and effective_from<=$3 order by effective_from desc,recorded_at desc limit 1) active
 from employees e left join attendance_days d on d.employee_id=e.id and d.work_date=$2
 left join settings_versions s on s.id=coalesce(d.settings_version_id,(select id from settings_versions where effective_from_date<=$2 order by effective_from_date desc limit 1))
 left join lateral(select * from employee_overtime_authorization_versions where employee_id=e.id and effective_from<=$3 order by effective_from desc,recorded_at desc limit 1)a on true
 left join lateral(select id,commitment from overtime_rate_versions where effective_from_date<=$2 order by effective_from_date desc limit 1)r on true where e.id=$1`,[id,date.toString(),at])).rows[0];
 if(!d)throw new ApiError(404,'EMPLOYEE_NOT_FOUND','Trabajador inexistente.');
 const config=overtimeSettingsSchema.parse({...overtimeDefaults,...overtimeSettingsSchema.partial().parse(d.content??{})});
 const entries=await periods(db,id,monday.toString(),date.toString(),at);
 const current=entries.find(p=>p.workDate===date.toString());
 const used=entries.reduce((n,p)=>n+p.recognizedMinutes,0);
 const remaining=Math.max(0,(config.weeklyOvertimeLimitMinutes??0)-used);
 const opens=d.scheduled_end_at;
 const closes=opens?new Date(Math.min(midnight,+opens+config.overtimeStartWindowMinutes*60000)):null;
 const capacity=Math.min(240,remaining,Math.floor((midnight-Math.max(+at,opens?.getTime()??0))/60000));
 const eligible=!!(d.enabled&&d.active&&d.rate&&capacity&&!current&&d.status==='OPEN'&&closes&&at<closes);
 const restriction=!d.enabled?'OVERTIME_NOT_AUTHORIZED':!d.rate||!config.weeklyOvertimeLimitMinutes?'OVERTIME_NOT_CONFIGURED':current?'OVERTIME_ALREADY_STARTED':!remaining?'OVERTIME_WEEKLY_LIMIT_REACHED':!capacity?'OVERTIME_DAILY_LIMIT_REACHED':!opens||!d.active||d.status!=='OPEN'||d.operational_state!=='WORKING'?'OVERTIME_INVALID_STATE':at<opens?'OVERTIME_NOT_AVAILABLE_YET':at>=closes!||at>=d.cutoff_at?'OVERTIME_WINDOW_EXPIRED':null;
 const info=overtimeBalanceSchema.parse({employeeId:id,authorized:!!d.enabled,weekStart:monday.toString(),weekEnd:monday.add({days:6}).toString(),dailyLimitMinutes:240,weeklyLimitMinutes:config.weeklyOvertimeLimitMinutes,weeklyConsumedMinutes:used,weeklyRemainingMinutes:remaining,availableTodayMinutes:eligible?capacity:0,canStart:!restriction,restriction,status:current?.status??'NOT_STARTED',startWindowOpensAt:opens?.toISOString()??null,startWindowClosesAt:closes?.toISOString()??null,startedAt:current?.startedAt??null,authorizedUntil:current?.authorizedUntil??null,recognizedMinutes:current?.recognizedMinutes??null});
 return {info,config,eligible,closes,day:d,until:new Date(+at+capacity*60000)};
}
export async function startPlan(db:DB,id:string,at:Date){
 const b=await balance(db,id,at);
 if(b.info.restriction)throw new ApiError(b.day.enabled?409:403,b.info.restriction,'No se pueden iniciar horas extra en este momento.');
 return {authorization:b.day.authorization,hash:b.day.hash,rate:b.day.rate,commitment:b.day.commitment,minutes:b.info.availableTodayMinutes,until:b.until.toISOString()};
}
export async function closing(db:DB,id:string,at:Date){
 const p=(await db.query<{id:string;started_at:Date}>("select id,started_at from attendance_overtime_periods where attendance_day_id=$1 and status='ACTIVE'",[id])).rows[0];
 if(!p)return null;
 const rows=await db.query<Move>('select movement_type as type,effective_at::text as "effectiveAt" from attendance_movements where attendance_day_id=$1 order by effective_at,recorded_at',[id]);
 return {periodId:p.id,...duration(rows.rows,+p.started_at,+at)};
}
