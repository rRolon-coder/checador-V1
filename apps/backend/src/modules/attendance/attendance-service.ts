import {balance,startPlan,closing} from '../overtime/service.js';
import {syncReminders} from '../push/reminders.js';
import {assertStart,calculateMeal,mealWindow} from './meal.js';
import { createHash, randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import {
  webReceiptSchema, personalStateSchema, type WebMovement,
  attendanceDayDetailSchema,
  attendanceDayListResponseSchema,
  attendanceMovementSchema,
  attendanceStateSchema,
  type AttendanceClassification,
  type AttendanceDayListQuery,
  type AttendanceMovementType,
  type AttendanceOperationalState,
} from '@checador/contracts';
import type { Pool, QueryResultRow } from 'pg';
import { z } from 'zod';

import { ApiError } from '../../shared/errors.js';
import type { IntegrityEventService } from '../integrity/event-service.js';
import { getInstallationTimezone, isPgError, type DatabaseConnection } from '../phase3/historical.js';
import { haversineDistanceMeters } from '../zones/geofence.js';
import { availableMovements, classifyCheckIn, classifyCheckOut, nextAttendanceState } from './attendance-rules.js';

const movementInputSchema = z.object({
  employeeId: z.uuid(),
  type: z.enum(['CHECK_IN', 'TEMPORARY_EXIT', 'TEMPORARY_RETURN', 'MEAL_START','MEAL_END','OVERTIME_START','CHECK_OUT']),
  effectiveAt: z.date(), receivedAt: z.date(),
  latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180),
  reason: z.string().trim().min(1).max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(180).optional(),
  web:z.object({userId:z.uuid(),accuracy:z.string(),hash:z.string()}).optional(),
}).superRefine((value, context) => {
  if (value.type === 'TEMPORARY_EXIT' && value.reason === undefined) context.addIssue({ code: 'custom', path: ['reason'], message: 'La salida temporal requiere un motivo.' });
});

export type RegisterAttendanceMovementInput = z.input<typeof movementInputSchema>;

interface DayRow extends QueryResultRow {
  id:string;employee_id:string;work_date:string|Date;schedule_assignment_id:string;schedule_assignment_hash:string;
  schedule_version_id:string;schedule_version_hash:string;settings_version_id:string;settings_version_hash:string;
  zone_id:string;scheduled_start_at:Date;scheduled_end_at:Date;cutoff_at:Date;status:'OPEN'|'COMPLETED'|'INCOMPLETE';
  operational_state:AttendanceOperationalState;revision:number;opened_at:Date;closed_at:Date|null;
}
interface MovementRow extends QueryResultRow {id:string;attendance_day_id:string;movement_type:AttendanceMovementType;effective_at:Date;received_at:Date;recorded_at:Date;reason:string|null;latitude:string;longitude:string;distance_meters:string;zone_id:string;zone_version_id:string;classification:AttendanceClassification|null;}
interface StatusRow extends QueryResultRow {id:string;status:'ACTIVE'|'SUSPENDED'|'INACTIVE';content_hash:string;}
interface ScheduleRow extends QueryResultRow {assignment_id:string;assignment_hash:string;version_id:string;version_hash:string;weekday:number;is_workday:boolean;start_time:string|null;end_time:string|null;}
interface SettingsRow extends QueryResultRow {id:string;content_hash:string;entry_late_minutes:number;exit_early_minutes:number;cutoff_grace_minutes:number;}
interface ZoneRow extends QueryResultRow {assignment_id:string;assignment_hash:string;zone_id:string;version_id:string;version_hash:string;latitude:string;longitude:string;radius_meters:string;}

function localDate(value:string|Date):string{return value instanceof Date?value.toISOString().slice(0,10):value;}
function decimal(value:number,scale:number):string{return value.toFixed(scale);}

export class AttendanceService {
  constructor(private readonly pool:Pool,private readonly integrity:IntegrityEventService,private readonly push=false){}

  private async status(database:DatabaseConnection,employeeId:string,at:Date):Promise<StatusRow>{
    const result=await database.query<StatusRow>(`select id,status::text,content_hash from employee_status_versions where employee_id=$1 and effective_from<=$2 order by effective_from desc,recorded_at desc,id desc limit 1`,[employeeId,at]);
    const row=result.rows[0];if(!row)throw new ApiError(404,'EMPLOYEE_NOT_FOUND','El trabajador no existe o no tiene estado laboral.');return row;
  }
  private async schedule(database:DatabaseConnection,employeeId:string,workDate:string,weekday:number):Promise<ScheduleRow|null>{
    const result=await database.query<ScheduleRow>(`with assignment as(select id,schedule_id,action,content_hash from employee_schedule_assignments where employee_id=$1 and effective_from_date<=$2 order by effective_from_date desc,recorded_at desc,id desc limit 1), version as(select sv.* from schedule_versions sv join assignment a on a.schedule_id=sv.schedule_id where a.action='ASSIGN' and sv.effective_from_date<=$2 order by sv.effective_from_date desc,sv.version desc limit 1) select a.id assignment_id,a.content_hash assignment_hash,v.id version_id,v.content_hash version_hash,d.weekday,d.is_workday,to_char(d.start_time,'HH24:MI') start_time,to_char(d.end_time,'HH24:MI') end_time from assignment a join version v on v.enabled join schedule_version_days d on d.version_id=v.id and d.weekday=$3`,[employeeId,workDate,weekday]);
    return result.rows[0]??null;
  }
  private async settings(database:DatabaseConnection,workDate:string):Promise<SettingsRow>{
    const result=await database.query<SettingsRow>(`select id,content_hash,entry_late_minutes,exit_early_minutes,cutoff_grace_minutes from settings_versions where effective_from_date<=$1 order by effective_from_date desc,version desc limit 1`,[workDate]);
    const row=result.rows[0];if(!row)throw new ApiError(409,'ATTENDANCE_SETTINGS_MISSING','No existe configuración laboral vigente.');return row;
  }
  private async zones(database:DatabaseConnection,employeeId:string,at:Date):Promise<ZoneRow[]>{
    return (await database.query<ZoneRow>(`with latest as(select distinct on(zone_id) id,zone_id,action,content_hash from employee_zone_assignment_events where employee_id=$1 and effective_from<=$2 order by zone_id,effective_from desc,recorded_at desc,id desc) select l.id assignment_id,l.content_hash assignment_hash,l.zone_id,zv.id version_id,zv.content_hash version_hash,zv.latitude::text,zv.longitude::text,zv.radius_meters::text from latest l join lateral(select * from zone_versions where zone_id=l.zone_id and effective_from<=$2 order by effective_from desc,version desc limit 1)zv on zv.enabled where l.action='GRANT' order by l.zone_id`,[employeeId,at])).rows;
  }
  private selectZone(zones:ZoneRow[],latitude:number,longitude:number,requiredZoneId?:string){
    const candidates=zones.filter(zone=>requiredZoneId===undefined||zone.zone_id===requiredZoneId).map(zone=>({zone,distance:haversineDistanceMeters(latitude,longitude,Number(zone.latitude),Number(zone.longitude))})).filter(item=>item.distance<=Number(item.zone.radius_meters)).sort((a,b)=>a.distance-b.distance||a.zone.zone_id.localeCompare(b.zone.zone_id));
    const selected=candidates[0];if(!selected)throw new ApiError(409,requiredZoneId?'ATTENDANCE_ZONE_MISMATCH':'OUTSIDE_AUTHORIZED_ZONE',requiredZoneId?'La ubicación no pertenece a la zona usada al iniciar la jornada.':'La ubicación no pertenece a una zona autorizada.');return selected;
  }
  private async day(database:DatabaseConnection,employeeId:string,workDate:string,lock=false):Promise<DayRow|null>{
    const result=await database.query<DayRow>(`select * from attendance_days where employee_id=$1 and work_date=$2 ${lock?'for update':''}`,[employeeId,workDate]);return result.rows[0]??null;
  }
  private mapMovement(row:MovementRow){return attendanceMovementSchema.parse({id:row.id,dayId:row.attendance_day_id,type:row.movement_type,effectiveAt:row.effective_at.toISOString(),receivedAt:row.received_at.toISOString(),recordedAt:row.recorded_at.toISOString(),reason:row.reason,latitude:row.latitude,longitude:row.longitude,distanceMeters:row.distance_meters,zoneId:row.zone_id,zoneVersionId:row.zone_version_id,classification:row.classification});}
  private mapDay(row:DayRow){return {id:row.id,employeeId:row.employee_id,workDate:localDate(row.work_date),status:row.status,operationalState:row.operational_state,zoneId:row.zone_id,scheduledStartAt:row.scheduled_start_at.toISOString(),scheduledEndAt:row.scheduled_end_at.toISOString(),cutoffAt:row.cutoff_at.toISOString(),openedAt:row.opened_at.toISOString(),closedAt:row.closed_at?.toISOString()??null};}
  private async movementByIdempotency(key:string){const row=(await this.pool.query<MovementRow>('select * from attendance_movements where idempotency_key=$1',[key])).rows[0];return row?this.mapMovement(row):null;}


  async personalState(employeeId:string,at=new Date()){
    const state=await this.state(employeeId,at);
    const status=await this.status(this.pool,employeeId,at);
    if(status.status==='INACTIVE'&&state.dayStatus!=='OPEN')await this.assertEmployeeWebAccess(employeeId);
    const day=await this.day(this.pool,employeeId,state.workDate);
    let start=day?.scheduled_start_at,end=day?.scheduled_end_at,cutoff=day?.cutoff_at;
    if(!day && state.availableMovements.length){
      const date=Temporal.PlainDate.from(state.workDate);
      const schedule=await this.schedule(this.pool,employeeId,state.workDate,date.dayOfWeek);
      if(schedule?.is_workday&&schedule.start_time&&schedule.end_time){
        const timezone=await getInstallationTimezone(this.pool);
        const instant=(time:string)=>new Date(date.toPlainDateTime(Temporal.PlainTime.from(time)).toZonedDateTime(timezone).epochMilliseconds);
        start=instant(schedule.start_time);end=instant(schedule.end_time);
        cutoff=new Date(end.getTime()+(await this.settings(this.pool,state.workDate)).cutoff_grace_minutes*60000);
      }else state.availableMovements=[];
    }
    if(cutoff&&at>=cutoff)state.availableMovements=[];
    const window=await mealWindow(this.pool,employeeId,state.workDate);
    const meal=day?(await this.getDay(day.id)).meal!:calculateMeal(window,[],false,+at);
    const extra=await balance(this.pool,employeeId,at);
    const next=[extra.day.scheduled_end_at,extra.closes,window.start,window.end,cutoff,Temporal.Instant.from(at.toISOString()).toZonedDateTimeISO(await getInstallationTimezone(this.pool)).add({days:1}).startOfDay().toInstant()].map(v=>v?v instanceof Date?v:new Date(v.epochMilliseconds):null).filter((v):v is Date=>!!v&&v>at).sort((a,b)=>+a-+b)[0];
    return personalStateSchema.parse({...state,overtime:extra.info,meal,nextStateChangeAt:next?.toISOString()??null,employeeStatus:status.status,serverTime:at.toISOString(),
      scheduledStartAt:start?.toISOString()??null,scheduledEndAt:end?.toISOString()??null,
      restriction:state.availableMovements.length?null:status.status!=='ACTIVE'?'EMPLOYEE_NOT_ACTIVE':cutoff&&at>=cutoff?'ATTENDANCE_CUTOFF_REACHED':day?'ATTENDANCE_DAY_CLOSED':'WORK_SCHEDULE_NOT_APPLICABLE'});
  }

  async registerWeb(employeeId:string,userId:string,key:string,body:WebMovement,at:Date){
    const idempotencyKey=['web',employeeId,userId,key.toLowerCase()].join(':');
    const hash=createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const lookup=async()=>{
      const row=(await this.pool.query<MovementRow & {request_hash:string}>('select * from attendance_movements where idempotency_key=$1 and actor_user_id=$2',[idempotencyKey,userId])).rows[0];
      if(row&&row.request_hash!==hash)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Solicitud reutilizada con datos diferentes.');
      return row?this.mapMovement(row):null;
    };
    let movement=await lookup();
    let created=false;
    if(!movement){
      try{
        movement=await this.registerMovement({employeeId,type:body.type,reason:body.reason,...body.location,
          effectiveAt:at,receivedAt:at,idempotencyKey,web:{userId,hash,accuracy:decimal(body.location.accuracyMeters,3)}});
        created=true;
      }catch(error){
        movement=await lookup();
        if(!movement)throw error;
      }
    }
    const zone=(await this.pool.query<{name:string}>('select name from zone_versions where id=$1',[movement.zoneVersionId])).rows[0];
    const state=await this.state(employeeId);
    return {created,receipt:webReceiptSchema.parse({movement:{...movement,zoneName:zone?.name},...state})};
  }

  async registerMovement(raw: RegisterAttendanceMovementInput){
    const input=movementInputSchema.parse(raw);if(!input.web&&input.idempotencyKey){const prior=await this.movementByIdempotency(input.idempotencyKey);if(prior)return prior;}
    const timezone=await getInstallationTimezone(this.pool);const zoned=Temporal.Instant.from(input.effectiveAt.toISOString()).toZonedDateTimeISO(timezone);const workDate=zoned.toPlainDate().toString();
    const priorDay=await this.day(this.pool,input.employeeId,workDate);const status=await this.status(this.pool,input.employeeId,input.effectiveAt);
    if(input.type==='CHECK_IN'&&status.status!=='ACTIVE')throw new ApiError(409,'EMPLOYEE_NOT_ACTIVE','Sólo un trabajador activo puede iniciar una jornada.');
    if(input.type!=='CHECK_IN'&&status.status!=='ACTIVE'&&(input.type==='TEMPORARY_EXIT'||input.type==='MEAL_START'))throw new ApiError(409,'EMPLOYEE_NOT_ACTIVE','Un trabajador suspendido o inactivo no puede iniciar una salida temporal.');
    if(input.type==='CHECK_IN'&&priorDay)throw new ApiError(409,'ATTENDANCE_DAY_ALREADY_EXISTS','Ya existe una jornada para el trabajador en esa fecha.');
    if(input.type!=='CHECK_IN'&&(!priorDay||priorDay.status!=='OPEN'))throw new ApiError(409,'OPEN_ATTENDANCE_DAY_NOT_FOUND','No existe una jornada abierta para el movimiento.');
    if(input.type==='MEAL_START')assertStart(await mealWindow(this.pool,input.employeeId,workDate),+input.effectiveAt,!!priorDay&&(await this.getDay(priorDay.id)).movements.some(m=>m.type==='MEAL_START'));
    if(input.type==='MEAL_END'&&priorDay?.operational_state!=='ON_MEAL')throw new ApiError(409,'MEAL_NOT_IN_PROGRESS','No hay comida en curso.');
    const schedule=input.type==='CHECK_IN'?await this.schedule(this.pool,input.employeeId,workDate,zoned.dayOfWeek):null;
    if(input.type==='CHECK_IN'&&(!schedule||!schedule.is_workday||!schedule.start_time||!schedule.end_time))throw new ApiError(409,'WORK_SCHEDULE_NOT_APPLICABLE','No existe un horario laboral aplicable para la fecha.');
    const settings=input.type==='CHECK_IN'?await this.settings(this.pool,workDate):null;
    const authorized=await this.zones(this.pool,input.employeeId,input.effectiveAt);const selected=this.selectZone(authorized,input.latitude,input.longitude,priorDay?.zone_id);
    let scheduledStart:Date;let scheduledEnd:Date;let cutoff:Date;
    if(schedule&&settings){const date=Temporal.PlainDate.from(workDate);const start=date.toPlainDateTime(Temporal.PlainTime.from(schedule.start_time!)).toZonedDateTime(timezone).toInstant();const end=date.toPlainDateTime(Temporal.PlainTime.from(schedule.end_time!)).toZonedDateTime(timezone).toInstant();const midnight=date.add({days:1}).toZonedDateTime({timeZone:timezone,plainTime:Temporal.PlainTime.from('00:00')}).toInstant();const candidate=end.add({minutes:settings.cutoff_grace_minutes});scheduledStart=new Date(start.epochMilliseconds);scheduledEnd=new Date(end.epochMilliseconds);cutoff=new Date(Temporal.Instant.compare(candidate,midnight)>0?midnight.epochMilliseconds:candidate.epochMilliseconds);}else{scheduledStart=priorDay!.scheduled_start_at;scheduledEnd=priorDay!.scheduled_end_at;cutoff=priorDay!.cutoff_at;}
    if(input.effectiveAt.getTime()>=new Date(Temporal.PlainDate.from(workDate).add({days:1}).toZonedDateTime({timeZone:timezone,plainTime:Temporal.PlainTime.from('00:00')}).toInstant().epochMilliseconds).getTime())throw new ApiError(409,'ATTENDANCE_DAY_BOUNDARY','La jornada no puede atravesar la medianoche local.');
    if(input.effectiveAt.getTime()>=cutoff.getTime())throw new ApiError(409,'ATTENDANCE_CUTOFF_REACHED','La jornada alcanzó su límite de cierre.');
    const currentState=priorDay?.operational_state??'OUTSIDE';const nextState=nextAttendanceState(currentState,input.type);
    const classification=input.type==='CHECK_IN'?classifyCheckIn(input.effectiveAt,scheduledStart,settings!.entry_late_minutes):input.type==='CHECK_OUT'?classifyCheckOut(input.effectiveAt,scheduledEnd,priorDay?Number((await this.pool.query<{exit_early_minutes:number}>('select exit_early_minutes from settings_versions where id=$1',[priorDay.settings_version_id])).rows[0]?.exit_early_minutes??0):settings!.exit_early_minutes):null;
    const dayId=priorDay?.id??randomUUID();const movementId=randomUUID();
    const plan=input.type==='OVERTIME_START'?await startPlan(this.pool,input.employeeId,input.effectiveAt):null;
    const finish=input.type==='CHECK_OUT'?await closing(this.pool,dayId,input.effectiveAt):null;
    if(priorDay&&input.effectiveAt>=scheduledEnd&&['TEMPORARY_EXIT','MEAL_START'].includes(input.type)&&!(await closing(this.pool,dayId,input.effectiveAt)))throw new ApiError(409,'OVERTIME_INVALID_STATE','Finaliza la jornada o inicia horas extra.');
    const references=[...(plan?[{type:'OVERTIME_AUTHORIZATION',id:plan.authorization,hash:plan.hash},{type:'OVERTIME_RATE_COMMITMENT',id:plan.rate,hash:plan.commitment}]:[]),{type:'EMPLOYEE_STATUS_VERSION',id:status.id,hash:status.content_hash},{type:'ZONE_ASSIGNMENT',id:selected.zone.assignment_id,hash:selected.zone.assignment_hash},{type:'ZONE_VERSION',id:selected.zone.version_id,hash:selected.zone.version_hash},...(schedule&&settings?[{type:'SCHEDULE_ASSIGNMENT',id:schedule.assignment_id,hash:schedule.assignment_hash},{type:'SCHEDULE_VERSION',id:schedule.version_id,hash:schedule.version_hash},{type:'WORKFORCE_SETTINGS_VERSION',id:settings.id,hash:settings.content_hash}]:[{type:'SCHEDULE_ASSIGNMENT',id:priorDay!.schedule_assignment_id,hash:priorDay!.schedule_assignment_hash},{type:'SCHEDULE_VERSION',id:priorDay!.schedule_version_id,hash:priorDay!.schedule_version_hash},{type:'WORKFORCE_SETTINGS_VERSION',id:priorDay!.settings_version_id,hash:priorDay!.settings_version_hash}])];
    try{
      const appended=await this.integrity.append({eventType:`ATTENDANCE_${input.type}`,employeeId:input.employeeId,effectiveAt:input.effectiveAt,actor:input.web?{type:'USER',userId:input.web.userId}:{type:'SYSTEM',userId:null},source:input.web?'EMPLOYEE':'SYSTEM',references,data:{...(plan?{authorizedUntil:plan.until,authorizedMinutes:plan.minutes}:{}),...(finish?{overtime:finish}:{}),...(input.web?{channel:'WEB',accuracyMeters:input.web.accuracy}:{}),attendanceDayId:dayId,movementId,movementType:input.type,receivedAt:input.receivedAt.toISOString(),reason:input.reason??null,latitude:decimal(input.latitude,8),longitude:decimal(input.longitude,8),distanceMeters:decimal(selected.distance,3),classification}},async(client,event)=>{
        await client.query('select id from employees where id=$1 for update',[input.employeeId]);if(input.web && !(await client.query('select id from employees where id=$1 and user_id=$2',[input.employeeId,input.web.userId])).rowCount)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','Vinculación modificada.');
        const lockedStatus=await this.status(client,input.employeeId,input.effectiveAt);if(lockedStatus.id!==status.id)throw new ApiError(409,'EMPLOYEE_STATUS_CONFLICT','El estado laboral cambió durante la operación.');
        const lockedDay=await this.day(client,input.employeeId,workDate,true);if((priorDay?.revision??null)!==(lockedDay?.revision??null))throw new ApiError(409,'ATTENDANCE_CONFLICT','La jornada cambió durante la operación.');
        if(plan&&!(await client.query("select id from employee_overtime_authorization_versions where employee_id=$1 order by effective_from desc,recorded_at desc limit 1",[input.employeeId])).rows.some((r:{id:string})=>r.id===plan.authorization))throw new ApiError(409,'OVERTIME_NOT_AUTHORIZED','La autorización cambió.');
        if(plan&&JSON.stringify(plan)!==JSON.stringify(await startPlan(client,input.employeeId,input.effectiveAt)))throw new ApiError(409,'ATTENDANCE_CONFLICT','Cambió el saldo o la autorización.');
        if(lockedDay){const last=(await client.query<{effective_at:Date}>('select effective_at from attendance_movements where attendance_day_id=$1 order by effective_at desc,recorded_at desc,id desc limit 1',[lockedDay.id])).rows[0];if(last&&input.effectiveAt.getTime()<last.effective_at.getTime())throw new ApiError(409,'ATTENDANCE_CHRONOLOGY_CONFLICT','El movimiento no puede ser anterior al último movimiento aceptado.');}
        const currentZones=await this.zones(client,input.employeeId,input.effectiveAt);const lockedZone=this.selectZone(currentZones,input.latitude,input.longitude,priorDay?.zone_id);if(lockedZone.zone.assignment_id!==selected.zone.assignment_id||lockedZone.zone.version_id!==selected.zone.version_id)throw new ApiError(409,'ATTENDANCE_CONFIGURATION_CONFLICT','La autorización geográfica cambió durante la operación.');
        if(input.type==='CHECK_IN'){
          const lockedSchedule=await this.schedule(client,input.employeeId,workDate,zoned.dayOfWeek);const lockedSettings=await this.settings(client,workDate);if(!schedule||!lockedSchedule||lockedSchedule.assignment_id!==schedule.assignment_id||lockedSchedule.version_id!==schedule.version_id||lockedSettings.id!==settings!.id)throw new ApiError(409,'ATTENDANCE_CONFIGURATION_CONFLICT','La configuración laboral cambió durante la operación.');
          await client.query(`insert into attendance_days(id,employee_id,work_date,schedule_assignment_id,schedule_assignment_hash,schedule_version_id,schedule_version_hash,settings_version_id,settings_version_hash,zone_id,scheduled_start_at,scheduled_end_at,cutoff_at,status,operational_state,revision,opened_at)values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'OPEN',$14,1,$15)`,[dayId,input.employeeId,workDate,schedule.assignment_id,schedule.assignment_hash,schedule.version_id,schedule.version_hash,settings!.id,settings!.content_hash,selected.zone.zone_id,scheduledStart,scheduledEnd,cutoff,nextState,input.effectiveAt]);
          await client.query(`insert into jobs(kind,logical_key,payload,run_at)values('ATTENDANCE_AUTO_CLOSE',$1,$2::jsonb,$3) on conflict(logical_key) do nothing`,[`attendance-auto-close:${dayId}`,JSON.stringify({attendanceDayId:dayId}),cutoff]);
        }else{
          if(!lockedDay||lockedDay.status!=='OPEN')throw new ApiError(409,'OPEN_ATTENDANCE_DAY_NOT_FOUND','No existe una jornada abierta para el movimiento.');
          await client.query(`update attendance_days set operational_state=$2,status=$3,closed_at=$4,revision=revision+1,updated_at=$5 where id=$1`,[dayId,nextState,input.type==='CHECK_OUT'?'COMPLETED':'OPEN',input.type==='CHECK_OUT'?input.effectiveAt:null,event.payload.recordedAt]);
        }
        await client.query(`insert into attendance_movements(id,attendance_day_id,event_id,movement_type,effective_at,received_at,recorded_at,reason,latitude,longitude,distance_meters,zone_id,zone_version_id,zone_version_hash,zone_assignment_id,zone_assignment_hash,employee_status_version_id,employee_status_version_hash,classification,source,idempotency_key,actor_user_id,accuracy_meters,request_hash)values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,[movementId,dayId,event.payload.eventId,input.type,input.effectiveAt,input.receivedAt,event.payload.recordedAt,input.reason??null,decimal(input.latitude,8),decimal(input.longitude,8),decimal(selected.distance,3),selected.zone.zone_id,selected.zone.version_id,selected.zone.version_hash,selected.zone.assignment_id,selected.zone.assignment_hash,status.id,status.content_hash,classification,input.web?"EMPLOYEE":"SYSTEM",input.idempotencyKey??null,input.web?.userId??null,input.web?.accuracy??null,input.web?.hash??null]);
        if(plan){
          await client.query("insert into attendance_overtime_periods(id,attendance_day_id,employee_id,start_movement_id,started_at,authorized_until,ordinary_cutoff,status,authorized_minutes,authorization_version_id,settings_version_id,rate_version_id) values($1,$2,$3,$4,$5,$6,$7,'ACTIVE',$8,$9,$10,$11)",[randomUUID(),dayId,input.employeeId,movementId,input.effectiveAt,plan.until,cutoff,plan.minutes,plan.authorization,priorDay!.settings_version_id,plan.rate]);
          await client.query('update attendance_days set cutoff_at=$2 where id=$1',[dayId,plan.until]);
          await client.query("update jobs set state='COMPLETED',lease_until=null,completed_at=now() where logical_key=$1",['attendance-auto-close:'+dayId]);
          await client.query("insert into jobs(kind,logical_key,payload,run_at) values('ATTENDANCE_AUTO_CLOSE',$1,$2,$3)",['overtime-close:'+dayId,{attendanceDayId:dayId},plan.until]);
        }
        if(finish)await client.query("update attendance_overtime_periods set status='COMPLETED',ended_at=$2,recognized_minutes=$3,permission_minutes=$4,closing_event_id=$5 where id=$1",[finish.periodId,input.effectiveAt,finish.recognizedMinutes,finish.permissionMinutes,event.payload.eventId]);
        if(input.type==='CHECK_IN'){
          const b=await balance(client,input.employeeId,input.effectiveAt);
          if(b.eligible&&b.closes&&b.closes>cutoff){
            await client.query('update attendance_days set cutoff_at=$2 where id=$1',[dayId,b.closes]);
            await client.query("update jobs set run_at=$2,state='PENDING',lease_until=null where logical_key=$1 and state<>'COMPLETED'",['attendance-auto-close:'+dayId,b.closes]);
          }
        }
        await client.query(`insert into attendance_event_refs(event_id,attendance_day_id,movement_id,event_kind,effective_at,recorded_at)values($1,$2,$3,'MOVEMENT',$4,$5)`,[event.payload.eventId,dayId,movementId,input.effectiveAt,event.payload.recordedAt]);if(this.push)await syncReminders(client,dayId);return movementId;
      });
      const row=(await this.pool.query<MovementRow>('select * from attendance_movements where id=$1',[appended.result])).rows[0];if(!row)throw new Error('Attendance movement missing after commit');return this.mapMovement(row);
    }catch(error){if(!input.web&&input.idempotencyKey){const prior=await this.movementByIdempotency(input.idempotencyKey);if(prior)return prior;}if(isPgError(error,'23505'))throw new ApiError(409,'ATTENDANCE_CONFLICT','La jornada o el movimiento ya fue registrado.');throw error;}
  }

  async getDay(dayId:string){const row=(await this.pool.query<DayRow>('select * from attendance_days where id=$1',[dayId])).rows[0];if(!row)throw new ApiError(404,'ATTENDANCE_DAY_NOT_FOUND','La jornada no existe.');const movements=await this.pool.query<MovementRow>('select * from attendance_movements where attendance_day_id=$1 order by effective_at,recorded_at,id',[dayId]);const items=movements.rows.map(item=>this.mapMovement(item));return attendanceDayDetailSchema.parse({...this.mapDay(row),movements:items,meal:calculateMeal(await mealWindow(this.pool,row.employee_id,localDate(row.work_date)),items,row.status!=='OPEN')});}
  async list(query:AttendanceDayListQuery,forcedEmployeeId?:string){const values:unknown[]=[];const conditions:string[]=[];const employeeId=forcedEmployeeId??query.employeeId;if(employeeId){values.push(employeeId);conditions.push(`employee_id=$${values.length}`);}if(query.from){values.push(query.from);conditions.push(`work_date>=$${values.length}`);}if(query.to){values.push(query.to);conditions.push(`work_date<=$${values.length}`);}if(query.status){values.push(query.status);conditions.push(`status=$${values.length}`);}const where=conditions.length?`where ${conditions.join(' and ')}`:'';const count=await this.pool.query<{total:string}>(`select count(*)::text total from attendance_days ${where}`,values);values.push(query.pageSize,(query.page-1)*query.pageSize);const rows=await this.pool.query<DayRow>(`select * from attendance_days ${where} order by work_date desc,created_at desc limit $${values.length-1} offset $${values.length}`,values);return attendanceDayListResponseSchema.parse({items:rows.rows.map(row=>this.mapDay(row)),page:query.page,pageSize:query.pageSize,total:Number(count.rows[0]?.total??0)});}
  async state(employeeId:string,at=new Date()){const timezone=await getInstallationTimezone(this.pool);const workDate=Temporal.Instant.from(at.toISOString()).toZonedDateTimeISO(timezone).toPlainDate().toString();const day=await this.day(this.pool,employeeId,workDate);const labor=await this.status(this.pool,employeeId,at);let movements=day?availableMovements(day.operational_state,day.status==='OPEN'):labor.status==='ACTIVE'?(['CHECK_IN'] as AttendanceMovementType[]):[];if(day?.status==='OPEN'&&labor.status!=='ACTIVE')movements=day.operational_state==='ON_PERMISSION'?['TEMPORARY_RETURN','CHECK_OUT']:day.operational_state==='ON_MEAL'?['MEAL_END','CHECK_OUT']:['CHECK_OUT'];
    if(day?.status==='OPEN'&&day.operational_state==='WORKING'&&labor.status==='ACTIVE'){
      const w=await mealWindow(this.pool,employeeId,workDate);
      if(w.start&&w.end&&at>=w.start&&at<w.end&&!(await this.getDay(day.id)).meal?.startedAt)movements.unshift('MEAL_START');
    }
    if(day?.status==='OPEN'&&day.operational_state==='WORKING'&&at>=day.scheduled_end_at){
      const b=await balance(this.pool,employeeId,at);
      if(b.info.status!=='ACTIVE')movements=b.info.canStart?['OVERTIME_START','CHECK_OUT']:['CHECK_OUT'];
    }
    if(day&&at>=day.cutoff_at)movements=[];
    return attendanceStateSchema.parse({employeeId,workDate,dayId:day?.id??null,dayStatus:day?.status??null,operationalState:day?.operational_state??'OUTSIDE',availableMovements:movements});}
  async employeeIdForUser(userId:string){return (await this.pool.query<{id:string}>('select id from employees where user_id=$1',[userId])).rows[0]?.id??null;}
  async assertEmployeeWebAccess(employeeId:string){const current=await this.status(this.pool,employeeId,new Date());if(current.status==='INACTIVE')throw new ApiError(403,'EMPLOYEE_ACCESS_INACTIVE','La cuenta no tiene acceso a funciones de trabajador mientras el vínculo laboral está inactivo.');}
}
