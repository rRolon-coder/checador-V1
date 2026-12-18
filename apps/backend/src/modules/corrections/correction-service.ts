import {ReportService} from '../reports/report-service.js';
import {sameIncident} from './incidents.js';
import type {RevokeJustificationRequest} from '@checador/contracts';
import {syncReminders} from '../push/reminders.js';
import {assertStart,calculateMeal,mealWindow} from '../attendance/meal.js';
import { randomUUID } from 'node:crypto';

import {
  attendanceDayDetailSchema,
  attendanceEffectiveDaySchema,
  attendanceHistoryDetailSchema,
  attendanceHistoryListResponseSchema,
  attendanceInterventionSchema,
  type AttendanceDayDetail,
  type AttendanceHistoryQuery,
  type CompleteAttendanceRequest,
  type CorrectAttendanceRequest,
  type InvalidateAttendanceRequest,
  type JustifyAttendanceRequest,
} from '@checador/contracts';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { recordActivity } from '../activity/activity.js';
import type { IntegrityEventService } from '../integrity/event-service.js';
import { getInstallationTimezone } from '../phase3/historical.js';
import { applyProjectionOperation, originalProjection, type ProjectionOperation } from './correction-projection.js';

type InterventionRequest=RevokeJustificationRequest|JustifyAttendanceRequest|CompleteAttendanceRequest|CorrectAttendanceRequest|InvalidateAttendanceRequest;
type Action='REVOKE_JUSTIFICATION'|'JUSTIFY'|'COMPLETE'|'CORRECT'|'INVALIDATE';
interface DayRow extends QueryResultRow{id:string;employee_id:string;work_date:string|Date;zone_id:string;scheduled_start_at:Date;scheduled_end_at:Date;cutoff_at:Date;status:'OPEN'|'COMPLETED'|'INCOMPLETE';operational_state:'OUTSIDE'|'WORKING'|'ON_PERMISSION'|'ON_MEAL';opened_at:Date;closed_at:Date|null;}
interface MovementRow extends QueryResultRow{id:string;attendance_day_id:string;movement_type:'CHECK_IN'|'TEMPORARY_EXIT'|'TEMPORARY_RETURN'|'MEAL_START'|'MEAL_END'|'CHECK_OUT';effective_at:Date;received_at:Date;recorded_at:Date;reason:string|null;latitude:string;longitude:string;distance_meters:string;zone_id:string;zone_version_id:string;classification:'ON_TIME'|'LATE'|'EARLY'|'AFTER_SCHEDULE'|null;}
interface ProjectionRow extends QueryResultRow{revision:number;projection:unknown;}
interface InterventionRow extends QueryResultRow{id:string;event_id:string;action:Action;scope:'DAY'|'MOVEMENT';employee_id:string;work_date:string|Date;attendance_day_id:string|null;target_movement_id:string|null;reason:string;actor_user_id:string;recorded_at:Date;revision:number;operation_data:Record<string,unknown>;}

function localDate(value:string|Date){return value instanceof Date?value.toISOString().slice(0,10):value;}

export class CorrectionService{
  constructor(private readonly pool:Pool,private readonly integrity:IntegrityEventService){}

  private async original(database:Pool|PoolClient,employeeId:string,workDate:string,lock=false):Promise<AttendanceDayDetail|null>{
    const row=(await database.query<DayRow>(`select * from attendance_days where employee_id=$1 and work_date=$2 ${lock?'for update':''}`,[employeeId,workDate])).rows[0];
    if(!row)return null;
    const movements=(await database.query<MovementRow>('select * from attendance_movements where attendance_day_id=$1 order by effective_at,recorded_at,id',[row.id])).rows;
    return attendanceDayDetailSchema.parse({id:row.id,employeeId:row.employee_id,workDate:localDate(row.work_date),status:row.status,operationalState:row.operational_state,zoneId:row.zone_id,scheduledStartAt:row.scheduled_start_at.toISOString(),scheduledEndAt:row.scheduled_end_at.toISOString(),cutoffAt:row.cutoff_at.toISOString(),openedAt:row.opened_at.toISOString(),closedAt:row.closed_at?.toISOString()??null,movements:movements.map(item=>({id:item.id,dayId:item.attendance_day_id,type:item.movement_type,effectiveAt:item.effective_at.toISOString(),receivedAt:item.received_at.toISOString(),recordedAt:item.recorded_at.toISOString(),reason:item.reason,latitude:item.latitude,longitude:item.longitude,distanceMeters:item.distance_meters,zoneId:item.zone_id,zoneVersionId:item.zone_version_id,classification:item.classification}))});
  }
  private operation(action:Action,input:InterventionRequest):ProjectionOperation{
    if(action==='REVOKE_JUSTIFICATION')return {action,scope:'DAY',justificationId:(input as RevokeJustificationRequest).justificationId};
    if(action==='JUSTIFY'){const value=input as JustifyAttendanceRequest;return{action,scope:value.scope,...(value.movementId?{targetMovementId:value.movementId}:{})};}
    if(action==='COMPLETE'){const value=input as CompleteAttendanceRequest;return{action,scope:value.scope,movements:value.movements.map(item=>({id:randomUUID(),type:item.type,effectiveAt:item.effectiveAt,reason:item.reason??null}))};}
    if(action==='CORRECT'){const value=input as CorrectAttendanceRequest;const changes={...(value.changes.type===undefined?{}:{type:value.changes.type}),...(value.changes.effectiveAt===undefined?{}:{effectiveAt:value.changes.effectiveAt}),...(!Object.hasOwn(value.changes,'reason')?{}:{reason:value.changes.reason??null})};return{action,scope:'MOVEMENT',targetMovementId:value.movementId,changes};}
    const value=input as InvalidateAttendanceRequest;return{action,scope:value.scope,...(value.movementId?{targetMovementId:value.movementId}:{})};
  }
  private mapIntervention(row:InterventionRow){return attendanceInterventionSchema.parse({id:row.id,eventId:row.event_id,action:row.action,scope:row.scope,employeeId:row.employee_id,workDate:localDate(row.work_date),attendanceDayId:row.attendance_day_id,targetMovementId:row.target_movement_id,reason:row.reason,actorUserId:row.actor_user_id,recordedAt:row.recorded_at.toISOString(),revision:row.revision,data:row.operation_data});}

  private async summary(db:Pool|PoolClient,employeeId:string,date:string){
    const day=(await new ReportService(db).calendar({employeeId,from:date,to:date,page:1,pageSize:1,view:'EFFECTIVE'})).items[0];
    return {incidents:day?.incidents,justificationStatus:day?.justificationStatus,legacyJustificationIds:day?.legacyJustificationIds};
  }

  private async targets(db:Pool|PoolClient,input:JustifyAttendanceRequest){
    const state=await this.summary(db,input.employeeId,input.workDate);
    const current=(state.incidents??[]).filter(x=>x.status!=='RESOLVED_BY_CORRECTION');
    const pending=current.filter(x=>x.status==='PENDING'&&(!input.movementId||input.movementId===x.movementId));
    const selected=pending.filter(x=>!input.incidents||input.incidents.some(y=>sameIncident(x,y)));
    if(input.movementId&&!selected.length||input.incidents&&selected.length!==input.incidents.length||current.length&&!selected.length)
      throw new ApiError(409,'INCIDENT_CONFLICT','Selecciona incidencias pendientes de esta jornada.');
    return {incidents:selected.map(({type,movementId})=>({type,movementId})),partial:!!input.incidents||current.length>0};
  }

  async intervene(actorUserId:string,action:Action,input:InterventionRequest){
    const interventionId=randomUUID();const operation=this.operation(action,input);if(operation.action==='JUSTIFY')Object.assign(operation,await this.targets(this.pool,input as JustifyAttendanceRequest));
    const data=JSON.parse(JSON.stringify(operation)) as Record<string,unknown>;
    const targetMovementId='targetMovementId'in operation?operation.targetMovementId??null:null;
    const references=[...(input.attendanceDayId?[{type:'ATTENDANCE_DAY',id:input.attendanceDayId,hash:null}]:[]),...(targetMovementId?[{type:'ATTENDANCE_EFFECTIVE_MOVEMENT',id:targetMovementId,hash:null}]:[])];
    await this.integrity.append({eventType:`ATTENDANCE_${action}`,employeeId:input.employeeId,effectiveAt:null,actor:{type:'USER',userId:actorUserId},source:'ADMIN',references,data:{interventionId,workDate:input.workDate,reason:input.reason,operation}},async(client,event)=>{
      const employee=(await client.query<{id:string}>('select id from employees where id=$1 for update',[input.employeeId])).rows[0];if(!employee)throw new ApiError(404,'EMPLOYEE_NOT_FOUND','El trabajador no existe.');
      const original=await this.original(client,input.employeeId,input.workDate,true);if(original?.status==='OPEN')throw new ApiError(409,'ATTENDANCE_DAY_OPEN','No se puede intervenir una jornada que todavía está abierta.');
      if(input.attendanceDayId!==undefined&&original?.id!==input.attendanceDayId)throw new ApiError(409,'ATTENDANCE_INTERVENTION_TARGET_CONFLICT','La jornada indicada no corresponde al trabajador y fecha.');
      const stored=(await client.query<ProjectionRow>('select revision,projection from attendance_effective_projections where employee_id=$1 and work_date=$2 for update',[input.employeeId,input.workDate])).rows[0];
      if(action==='INVALIDATE'&&operation.scope==='DAY'&&!original&&!stored)throw new ApiError(404,'ATTENDANCE_HISTORY_NOT_FOUND','No existe una jornada que pueda invalidarse.');
      const current=stored?attendanceEffectiveDaySchema.parse(stored.projection):originalProjection(input.employeeId,input.workDate,original);
      if(current.revision!==input.expectedRevision)throw new ApiError(409,'ATTENDANCE_INTERVENTION_REVISION_CONFLICT','El historial efectivo cambió; vuelve a cargarlo antes de intervenir.');
      if(operation.action==='JUSTIFY'){
        const checked=await this.targets(client,input as JustifyAttendanceRequest);
        if(JSON.stringify(checked.incidents)!==JSON.stringify(operation.incidents))throw new ApiError(409,'INCIDENT_CONFLICT','Actualiza las incidencias.');
      }
      if(operation.action==='REVOKE_JUSTIFICATION'){
        const originalJustification=await client.query<InterventionRow>(`select * from attendance_interventions where employee_id=$1 and work_date=$2 and id=$3 and action='JUSTIFY'
          and not exists(select 1 from attendance_interventions where action='REVOKE_JUSTIFICATION' and operation_data->>'justificationId'=$3::uuid::text)`,[input.employeeId,input.workDate,operation.justificationId]);
        const target=originalJustification.rows[0];
        if(!target)throw new ApiError(409,'JUSTIFICATION_NOT_ACTIVE','La justificación no está vigente para esta jornada.');
        if(!target.operation_data.partial){
          if(target.target_movement_id){
            const movement=current.movements.find(x=>x.id===target.target_movement_id);
            if(movement?.justification===target.reason)movement.justification=null;
          }else if(current.justification===target.reason)current.justification=null;
        }
      }
      const timezone=await getInstallationTimezone(client);const effective=applyProjectionOperation(current,operation,interventionId,input.reason,timezone);
      const starts=effective.movements.filter(m=>m.includedInEffective&&m.type==='MEAL_START');
      if(starts.length)assertStart(await mealWindow(client,input.employeeId,input.workDate),Date.parse(starts[0]!.effectiveAt),starts.length>1);
      await client.query(`insert into attendance_interventions(id,event_id,employee_id,attendance_day_id,target_movement_id,action,scope,work_date,reason,operation_data,actor_user_id,recorded_at,revision)values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)`,[interventionId,event.payload.eventId,input.employeeId,original?.id??null,targetMovementId,action,operation.scope,input.workDate,input.reason,JSON.stringify(data),actorUserId,event.payload.recordedAt,effective.revision]);
      await client.query(`insert into attendance_effective_projections(employee_id,work_date,original_day_id,latest_intervention_id,revision,projection,updated_at)values($1,$2,$3,$4,$5,$6::jsonb,$7) on conflict(employee_id,work_date)do update set original_day_id=excluded.original_day_id,latest_intervention_id=excluded.latest_intervention_id,revision=excluded.revision,projection=excluded.projection,updated_at=excluded.updated_at`,[input.employeeId,input.workDate,original?.id??null,interventionId,effective.revision,JSON.stringify(effective),event.payload.recordedAt]);
      const openDays=await client.query<{id:string}>("select id from attendance_days where employee_id=$1 and status='OPEN'",[input.employeeId]);
      for(const open of openDays.rows)await syncReminders(client,open.id);
      await recordActivity(client,{actorId:actorUserId,action:'ATTENDANCE_INTERVENED',targetRef:`employee:${input.employeeId}:date:${input.workDate}`,metadata:{interventionId,action,scope:operation.scope,revision:effective.revision}});
    });
    return this.detail(input.employeeId,input.workDate);
  }

  async detail(employeeId:string,workDate:string){
    const original=await this.original(this.pool,employeeId,workDate);const projection=(await this.pool.query<ProjectionRow>('select revision,projection from attendance_effective_projections where employee_id=$1 and work_date=$2',[employeeId,workDate])).rows[0];
    const interventions=(await this.pool.query<InterventionRow>('select * from attendance_interventions where employee_id=$1 and work_date=$2 order by revision',[employeeId,workDate])).rows.map(row=>this.mapIntervention(row));
    if(!original&&!projection&&interventions.length===0)throw new ApiError(404,'ATTENDANCE_HISTORY_NOT_FOUND','No existe historial para el trabajador y fecha.');
    const w=await mealWindow(this.pool,employeeId,workDate);
    const effective=projection?attendanceEffectiveDaySchema.parse(projection.projection):originalProjection(employeeId,workDate,original);
    if(original)original.meal=calculateMeal(w,original.movements,original.status!=='OPEN');
    if(effective.status)effective.meal=calculateMeal(w,effective.movements,effective.status!=='OPEN');
    return attendanceHistoryDetailSchema.parse({...await this.summary(this.pool,employeeId,workDate),original,effective,interventions});
  }

  async list(query:AttendanceHistoryQuery,forcedEmployeeId?:string){
    const employeeId=forcedEmployeeId??query.employeeId;if(!employeeId)throw new ApiError(400,'EMPLOYEE_REQUIRED','Se requiere employeeId.');
    const values:unknown[]=[employeeId];const conditions=['employee_id=$1'];if(query.from){values.push(query.from);conditions.push(`work_date>=$${values.length}`);}if(query.to){values.push(query.to);conditions.push(`work_date<=$${values.length}`);}const where=conditions.join(' and ');
    const base=`with keys as(select employee_id,work_date from attendance_days union select employee_id,work_date from attendance_effective_projections) select k.employee_id,k.work_date,d.id original_day_id,d.status original_status,p.revision,p.projection from keys k left join attendance_days d using(employee_id,work_date) left join attendance_effective_projections p using(employee_id,work_date) where ${where}`;
    const count=(await this.pool.query<{total:string}>(`select count(*)::text total from(${base})q`,values)).rows[0]?.total??'0';values.push(query.pageSize,(query.page-1)*query.pageSize);
    const rows=await this.pool.query<{employee_id:string;work_date:string|Date;original_day_id:string|null;original_status:'OPEN'|'COMPLETED'|'INCOMPLETE'|null;revision:number|null;projection:unknown}>(`${base} order by k.work_date desc limit $${values.length-1} offset $${values.length}`,values);
    const dates=rows.rows.map(row=>localDate(row.work_date));
    const summaries=await new ReportService(this.pool).historyPage(employeeId,dates);
    const originals=await this.pool.query<{day:string;type:string;at:Date}>(
      `select d.work_date::text as day,m.movement_type as type,m.effective_at as at
       from attendance_days d join attendance_movements m on m.attendance_day_id=d.id
       where d.employee_id=$1 and d.work_date=any($2::date[])
       order by m.effective_at,m.recorded_at,m.id`,[employeeId,dates]);
    const moves=new Map<string,{type:string;effectiveAt:string}[]>();
    for(const row of originals.rows){
      const list=moves.get(row.day)??[];
      list.push({type:row.type,effectiveAt:row.at.toISOString()});
      moves.set(row.day,list);
    }
    const items=rows.rows.map(row=>{
      const workDate=localDate(row.work_date);
      const detail=summaries.get(workDate)!;
      const meal=detail.meal!;
      const window={start:meal.scheduledStartAt?new Date(meal.scheduledStartAt):null,
        end:meal.scheduledEndAt?new Date(meal.scheduledEndAt):null,tolerance:meal.returnToleranceMinutes};
      const effective=row.projection?attendanceEffectiveDaySchema.parse(row.projection):null;
      return {incidents:detail.incidents,justificationStatus:detail.justificationStatus,
        legacyJustificationIds:detail.legacyJustificationIds,
        originalMeal:row.original_day_id?calculateMeal(window,moves.get(workDate)??[],row.original_status!=='OPEN'):null,
        effectiveMeal:(effective?effective.status:row.original_status)?meal:null,
        employeeId,workDate,originalDayId:row.original_day_id,
        disposition:effective?.disposition??'ATTENDANCE',status:effective?.status??row.original_status,
        revision:effective?.revision??0,hasInterventions:(row.revision??0)>0};
    });
    return attendanceHistoryListResponseSchema.parse({items,page:query.page,pageSize:query.pageSize,total:Number(count)});
  }
}
