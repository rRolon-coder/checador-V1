import { Temporal } from '@js-temporal/polyfill';
import {
  attendanceEffectiveDaySchema,
  calendarDaySchema,
  calendarResponseSchema,
  dashboardStatisticsSchema,
  operationalDashboardSchema,
  reportListResponseSchema,
  reportRowSchema,
  type AttendanceClassification,
  type AttendanceMovementType,
  type CalendarDay,
  type CalendarQuery,
  type DashboardStatisticsQuery,
  type ReportFilters,
  type ReportListQuery,
  type ReportRow,
  type ReportType,
  type ReportingView,
} from '@checador/contracts';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { getInstallationTimezone } from '../phase3/historical.js';

interface EmployeeRow extends QueryResultRow { id:string;employee_number:string;full_name:string;created_at:Date; }
interface StatusRow extends QueryResultRow { employee_id:string;status:'ACTIVE'|'SUSPENDED'|'INACTIVE';effective_from:Date; }
interface AssignmentRow extends QueryResultRow { id:string;employee_id:string;schedule_id:string|null;action:'ASSIGN'|'UNASSIGN';effective_from_date:string|Date; }
interface ScheduleVersionRow extends QueryResultRow { id:string;schedule_id:string;name:string;enabled:boolean;effective_from_date:string|Date; }
interface ScheduleDayRow extends QueryResultRow { version_id:string;weekday:number;is_workday:boolean;start_time:string|null;end_time:string|null; }
interface SettingsRow extends QueryResultRow { effective_from_date:string|Date;entry_late_minutes:number;exit_early_minutes:number; }
interface DayRow extends QueryResultRow { id:string;employee_id:string;work_date:string|Date;status:'OPEN'|'COMPLETED'|'INCOMPLETE';operational_state:'OUTSIDE'|'WORKING'|'ON_PERMISSION'|'ON_MEAL';zone_id:string;scheduled_start_at:Date;scheduled_end_at:Date; }
interface MovementRow extends QueryResultRow { id:string;attendance_day_id:string;movement_type:AttendanceMovementType;effective_at:Date;reason:string|null;classification:AttendanceClassification|null; }
interface ProjectionRow extends QueryResultRow { employee_id:string;work_date:string|Date;projection:unknown; }
interface InterventionRow extends QueryResultRow { id:string;employee_id:string;work_date:string|Date;action:'JUSTIFY'|'COMPLETE'|'CORRECT'|'INVALIDATE';reason:string;actor_user_id:string;actor_name:string;recorded_at:Date; }

interface InternalMovement { id:string;type:AttendanceMovementType;effectiveAt:string;reason:string|null;classification:AttendanceClassification|null;origin:'ORDINARY'|'ADMINISTRATIVE';included:boolean; }
interface InternalDay { calendar:CalendarDay;movements:InternalMovement[];zoneId:string|null;scheduledStartAt:string|null;scheduledEndAt:string|null;entryTolerance:number;exitTolerance:number;interventions:InterventionRow[]; }

function dateValue(value:string|Date){
  // pg maps DATE to midnight in the process timezone. Preserve its calendar fields.
  return value instanceof Date?Temporal.PlainDate.from({year:value.getFullYear(),month:value.getMonth()+1,day:value.getDate()}).toString():value;
}
function ratio(numerator:number,denominator:number){return{numerator,denominator,percentage:denominator===0?null:Math.round(numerator*10_000/denominator)/100};}
function minutes(from:string,to:string){return Math.max(0,Math.round((Date.parse(to)-Date.parse(from))/60_000));}

export class ReportService{
  constructor(private readonly pool:Pool|PoolClient,private readonly snapshotAt?:Date){}

  private validateRange(from:string,to:string){
    const days=Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to),{largestUnit:'days'}).days;
    if(days<0)throw new ApiError(400,'REPORT_DATE_RANGE_INVALID','El intervalo de fechas no es válido.');
    if(days>366)throw new ApiError(400,'REPORT_DATE_RANGE_TOO_LARGE','El intervalo máximo de consulta es de 367 días inclusivos.');
  }

  private dateSequence(from:string,to:string){const values:string[]=[];let date=Temporal.PlainDate.from(from);const end=Temporal.PlainDate.from(to);while(Temporal.PlainDate.compare(date,end)<=0){values.push(date.toString());date=date.add({days:1});}return values;}
  private instantForDate(date:string,timezone:string,end:boolean){const plain=Temporal.PlainDate.from(date).toPlainDateTime(end?Temporal.PlainTime.from('23:59:59.999'):Temporal.PlainTime.from('00:00'));return plain.toZonedDateTime(timezone).toInstant().epochMilliseconds;}

  private async dataset(filters:Pick<ReportFilters,'from'|'to'|'employeeId'|'scheduleId'|'laborStatus'|'zoneId'|'dayStatus'>,view:ReportingView){
    this.validateRange(filters.from,filters.to);const timezone=await getInstallationTimezone(this.pool);const generatedAt=this.snapshotAt??new Date();
    const today=Temporal.Instant.from(generatedAt.toISOString()).toZonedDateTimeISO(timezone).toPlainDate().toString();
    const employeeParams:unknown[]=[];let employeeWhere='';if(filters.employeeId){employeeParams.push(filters.employeeId);employeeWhere='where id=$1';}
    const employees=(await this.pool.query<EmployeeRow>(`select id,employee_number,full_name,created_at from employees ${employeeWhere} order by employee_number,id`,employeeParams)).rows;
    const ids=employees.map(item=>item.id);if(ids.length===0)return{timezone,generatedAt:generatedAt.toISOString(),today,days:[] as InternalDay[]};
    const [statuses,assignments,versions,scheduleDays,settings,days,movements,projections,interventions]=await Promise.all([
      this.pool.query<StatusRow>('select employee_id,status,effective_from from employee_status_versions where employee_id=any($1::uuid[]) order by employee_id,effective_from,recorded_at,id',[ids]),
      this.pool.query<AssignmentRow>('select id,employee_id,schedule_id,action,effective_from_date from employee_schedule_assignments where employee_id=any($1::uuid[]) and effective_from_date<=$2 order by employee_id,effective_from_date,recorded_at,id',[ids,filters.to]),
      this.pool.query<ScheduleVersionRow>('select id,schedule_id,name,enabled,effective_from_date from schedule_versions where effective_from_date<=$1 order by schedule_id,effective_from_date,version',[filters.to]),
      this.pool.query<ScheduleDayRow>('select version_id,weekday,is_workday,start_time::text,end_time::text from schedule_version_days'),
      this.pool.query<SettingsRow>('select effective_from_date,entry_late_minutes,exit_early_minutes from settings_versions where effective_from_date<=$1 order by effective_from_date,version',[filters.to]),
      this.pool.query<DayRow>('select id,employee_id,work_date,status,operational_state,zone_id,scheduled_start_at,scheduled_end_at from attendance_days where employee_id=any($1::uuid[]) and work_date between $2 and $3',[ids,filters.from,filters.to]),
      this.pool.query<MovementRow>('select m.id,m.attendance_day_id,m.movement_type,m.effective_at,m.reason,m.classification from attendance_movements m join attendance_days d on d.id=m.attendance_day_id where d.employee_id=any($1::uuid[]) and d.work_date between $2 and $3 order by m.effective_at,m.recorded_at,m.id',[ids,filters.from,filters.to]),
      this.pool.query<ProjectionRow>('select employee_id,work_date,projection from attendance_effective_projections where employee_id=any($1::uuid[]) and work_date between $2 and $3',[ids,filters.from,filters.to]),
      this.pool.query<InterventionRow>('select i.id,i.employee_id,i.work_date,i.action,i.reason,i.actor_user_id,u.display_name actor_name,i.recorded_at from attendance_interventions i join users u on u.id=i.actor_user_id where i.employee_id=any($1::uuid[]) and i.work_date between $2 and $3 order by i.recorded_at,i.revision',[ids,filters.from,filters.to]),
    ]);
    const statusRows=statuses.rows;const assignmentRows=assignments.rows;const versionRows=versions.rows;const dayDefinitions=scheduleDays.rows;const settingRows=settings.rows;
    const originalDays=new Map(days.rows.map(item=>[`${item.employee_id}:${dateValue(item.work_date)}`,item]));
    const movementMap=new Map<string,MovementRow[]>();for(const row of movements.rows){const list=movementMap.get(row.attendance_day_id)??[];list.push(row);movementMap.set(row.attendance_day_id,list);}
    const projectionMap=new Map(projections.rows.map(item=>[`${item.employee_id}:${dateValue(item.work_date)}`,attendanceEffectiveDaySchema.parse(item.projection)]));
    const interventionMap=new Map<string,InterventionRow[]>();for(const row of interventions.rows){const key=`${row.employee_id}:${dateValue(row.work_date)}`;const list=interventionMap.get(key)??[];list.push(row);interventionMap.set(key,list);}
    const result:InternalDay[]=[];
    for(const employee of employees)for(const localDate of this.dateSequence(filters.from,filters.to)){
      const future=localDate>today;const cutoff=localDate===today?generatedAt.getTime():this.instantForDate(localDate,timezone,true);
      const status=statusRows.filter(item=>item.employee_id===employee.id&&item.effective_from.getTime()<=cutoff).at(-1)?.status??null;
      const assignment=assignmentRows.filter(item=>item.employee_id===employee.id&&dateValue(item.effective_from_date)<=localDate).at(-1);
      const scheduleId=assignment?.action==='ASSIGN'?assignment.schedule_id:null;
      const version=scheduleId?versionRows.filter(item=>item.schedule_id===scheduleId&&dateValue(item.effective_from_date)<=localDate).at(-1):undefined;
      const weekday=Temporal.PlainDate.from(localDate).dayOfWeek;const definition=version?.enabled?dayDefinitions.find(item=>item.version_id===version.id&&item.weekday===weekday):undefined;
      const setting=settingRows.filter(item=>dateValue(item.effective_from_date)<=localDate).at(-1);
      const key=`${employee.id}:${localDate}`;const original=originalDays.get(key);const projection=projectionMap.get(key);const dayInterventions=interventionMap.get(key)??[];
      const selected=view==='EFFECTIVE'?projection:undefined;const effectiveDisposition=selected?.disposition??(original?'ATTENDANCE':null);const effectiveStatus=selected?selected.status:original?.status??null;
      let internalMovements:InternalMovement[];
      if(selected){internalMovements=selected.movements.map(item=>({id:item.id,type:item.type,effectiveAt:item.effectiveAt,reason:item.reason,classification:item.classification,origin:item.origin,included:selected.disposition==='ATTENDANCE'&&item.includedInEffective}));}
      else internalMovements=(original?movementMap.get(original.id)??[]:[]).map(item=>({id:item.id,type:item.movement_type,effectiveAt:item.effective_at.toISOString(),reason:item.reason,classification:item.classification,origin:'ORDINARY',included:true}));
      let category:CalendarDay['category'];
      if(future)category='FUTURE';else if(status===null||employee.created_at.getTime()>cutoff)category='NOT_EMPLOYED';else if(status!=='ACTIVE')category='NOT_ACTIVE';else if(!definition)category='NO_SCHEDULE';else if(!definition.is_workday)category='REST_DAY';else if(effectiveDisposition==='JUSTIFIED_ABSENCE')category='JUSTIFIED';else if(effectiveDisposition==='INVALIDATED')category='INVALIDATED';else if(effectiveStatus!==null)category='WORKDAY_WITH_RECORD';else if(localDate===today)category='CURRENT_IN_PROGRESS';else category='WORKDAY_NO_RECORD';
      const calendar=calendarDaySchema.parse({employeeId:employee.id,employeeNumber:employee.employee_number,employeeName:employee.full_name,localDate,laborStatus:status,scheduleAssignmentId:assignment?.id??null,scheduleId:scheduleId??null,scheduleVersionId:version?.id??null,scheduleName:version?.name??null,isWorkday:definition?.is_workday??null,scheduledStartTime:definition?.start_time?.slice(0,5)??null,scheduledEndTime:definition?.end_time?.slice(0,5)??null,originalDayId:original?.id??null,originalStatus:original?.status??null,effectiveDisposition,effectiveStatus,operationalState:original?.operational_state??'OUTSIDE',hasInterventions:dayInterventions.length>0,interventionCount:dayInterventions.length,category});
      if(filters.scheduleId&&calendar.scheduleId!==filters.scheduleId)continue;if(filters.laborStatus&&calendar.laborStatus!==filters.laborStatus)continue;if(filters.zoneId&&original?.zone_id!==filters.zoneId)continue;if(filters.dayStatus&&calendar.effectiveStatus!==filters.dayStatus)continue;
      result.push({calendar,movements:internalMovements,zoneId:original?.zone_id??null,scheduledStartAt:original?.scheduled_start_at.toISOString()??this.scheduledInstant(localDate,definition?.start_time??null,timezone),scheduledEndAt:original?.scheduled_end_at.toISOString()??this.scheduledInstant(localDate,definition?.end_time??null,timezone),entryTolerance:setting?.entry_late_minutes??0,exitTolerance:setting?.exit_early_minutes??0,interventions:dayInterventions});
    }
    return{timezone,generatedAt:generatedAt.toISOString(),today,days:result};
  }

  private scheduledInstant(localDate:string,time:string|null,timezone:string){if(!time)return null;return Temporal.PlainDate.from(localDate).toPlainDateTime(Temporal.PlainTime.from(time)).toZonedDateTime(timezone).toInstant().toString();}
  private classification(day:InternalDay,movement:InternalMovement){if(movement.classification!==null&&movement.origin==='ORDINARY')return movement.classification;const scheduled=movement.type==='CHECK_IN'?day.scheduledStartAt:movement.type==='CHECK_OUT'?day.scheduledEndAt:null;if(!scheduled)return null;const delta=Date.parse(movement.effectiveAt)-Date.parse(scheduled);if(movement.type==='CHECK_IN')return delta<=day.entryTolerance*60_000?'ON_TIME':'LATE';if(delta<(-day.exitTolerance*60_000))return'EARLY';if(delta<=0)return'ON_TIME';return'AFTER_SCHEDULE';}

  async calendar(query:CalendarQuery){const data=await this.dataset({...query,zoneId:undefined,dayStatus:undefined},'EFFECTIVE');const total=data.days.length;const start=(query.page-1)*query.pageSize;return calendarResponseSchema.parse({timezone:data.timezone,generatedAt:data.generatedAt,items:data.days.slice(start,start+query.pageSize).map(item=>item.calendar),page:query.page,pageSize:query.pageSize,total});}

  async operational(date?:string){const timezone=await getInstallationTimezone(this.pool);const now=new Date();const localDate=date??Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timezone).toPlainDate().toString();const data=await this.dataset({from:localDate,to:localDate},'EFFECTIVE');const counts={ACTIVE:0,SUSPENDED:0,INACTIVE:0};for(const day of data.days)if(day.calendar.laborStatus)counts[day.calendar.laborStatus]++;
    const autoClosed=await this.pool.query<{count:number}>("select count(distinct d.id)::int count from attendance_days d join attendance_event_refs r on r.attendance_day_id=d.id and r.event_kind='AUTO_CLOSE' where d.work_date=$1",[localDate]);
    const incidents=data.days.filter(item=>item.calendar.category==='WORKDAY_NO_RECORD'||item.calendar.category==='INVALIDATED'||item.calendar.effectiveStatus==='INCOMPLETE').length;
    return operationalDashboardSchema.parse({localDate,timezone,generatedAt:now.toISOString(),workersByLaborStatus:counts,working:data.days.filter(item=>item.calendar.operationalState==='WORKING').length,onMeal:data.days.filter(item=>item.calendar.operationalState==="ON_MEAL").length,onPermission:data.days.filter(item=>item.calendar.operationalState==='ON_PERMISSION').length,completedDays:data.days.filter(item=>item.calendar.effectiveStatus==='COMPLETED').length,autoClosedDays:autoClosed.rows[0]?.count??0,expectedWithoutRecord:data.days.filter(item=>item.calendar.category==='WORKDAY_NO_RECORD').length,incidents,justifications:data.days.filter(item=>item.calendar.category==='JUSTIFIED'||item.interventions.some(value=>value.action==='JUSTIFY')).length});}

  async statistics(query:DashboardStatisticsQuery){const data=await this.dataset(query,query.view);const valid=data.days.filter(item=>item.calendar.category!=='FUTURE'&&item.calendar.category!=='CURRENT_IN_PROGRESS');const expected=valid.filter(item=>item.calendar.isWorkday&&item.calendar.laborStatus==='ACTIVE');const withRecord=expected.filter(item=>item.calendar.category==='WORKDAY_WITH_RECORD');const withoutRecord=expected.filter(item=>item.calendar.category==='WORKDAY_NO_RECORD');const included=valid.flatMap(day=>day.movements.filter(item=>item.included).map(movement=>({day,movement,classification:this.classification(day,movement)}))).filter(item=>query.classification===undefined||item.classification===query.classification);
    const entries=included.filter(item=>item.movement.type==='CHECK_IN');const exits=included.filter(item=>item.movement.type==='CHECK_OUT');const temporary=this.temporaryIntervals(valid);const durations=this.dayDurationDetails(valid);const netDurations=durations.filter(item=>item.withoutTemporary!==null);
    const actions={JUSTIFY:0,COMPLETE:0,CORRECT:0,INVALIDATE:0};for(const item of valid)for(const intervention of item.interventions)if(query.interventionAction===undefined||intervention.action===query.interventionAction)actions[intervention.action]++;
    const series=this.dateSequence(query.from,query.to).filter(date=>date<=data.today).map(localDate=>{const rows=valid.filter(item=>item.calendar.localDate===localDate);const exp=rows.filter(item=>item.calendar.isWorkday&&item.calendar.laborStatus==='ACTIVE');const movementRows=rows.flatMap(day=>day.movements.filter(item=>item.included).map(movement=>({day,movement,classification:this.classification(day,movement)}))).filter(item=>query.classification===undefined||item.classification===query.classification);return{localDate,expectedWorkdays:exp.length,withRecord:exp.filter(item=>item.calendar.category==='WORKDAY_WITH_RECORD').length,withoutRecord:exp.filter(item=>item.calendar.category==='WORKDAY_NO_RECORD').length,completed:rows.filter(item=>item.calendar.effectiveStatus==='COMPLETED').length,incomplete:rows.filter(item=>item.calendar.effectiveStatus==='INCOMPLETE').length,onTimeEntries:movementRows.filter(item=>item.movement.type==='CHECK_IN'&&item.classification==='ON_TIME').length,lateEntries:movementRows.filter(item=>item.movement.type==='CHECK_IN'&&item.classification==='LATE').length};});
    const onTimeEntries=entries.filter(item=>item.classification==='ON_TIME').length;const onTimeExits=exits.filter(item=>item.classification==='ON_TIME').length;
    return dashboardStatisticsSchema.parse({from:query.from,to:query.to,view:query.view,timezone:data.timezone,generatedAt:data.generatedAt,days:{expected:expected.length,withRecord:withRecord.length,withoutRecord:withoutRecord.length,completed:valid.filter(item=>item.calendar.effectiveStatus==='COMPLETED').length,incomplete:valid.filter(item=>item.calendar.effectiveStatus==='INCOMPLETE').length,justified:valid.filter(item=>item.calendar.category==='JUSTIFIED').length},entries:{onTime:onTimeEntries,late:entries.filter(item=>item.classification==='LATE').length,ratioOnTime:ratio(onTimeEntries,entries.length)},exits:{early:exits.filter(item=>item.classification==='EARLY').length,onTime:onTimeExits,afterSchedule:exits.filter(item=>item.classification==='AFTER_SCHEDULE').length,ratioOnTime:ratio(onTimeExits,exits.length)},temporaryExits:{total:temporary.length,knownDurationCount:temporary.filter(item=>item.duration!==null).length,knownDurationMinutes:temporary.reduce((sum,item)=>sum+(item.duration??0),0)},dayDurations:{knownCount:durations.length,knownMinutes:durations.reduce((sum,value)=>sum+value.total,0),knownWithoutTemporaryCount:netDurations.length,knownWithoutTemporaryMinutes:netDurations.reduce((sum,value)=>sum+(value.withoutTemporary??0),0)},interventions:{total:Object.values(actions).reduce((sum,value)=>sum+value,0),...actions},series});}

  private temporaryIntervals(days:InternalDay[]){return days.flatMap(day=>{const movements=day.movements.filter(item=>item.included).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt));return movements.flatMap((movement,index)=>{if(movement.type!=='TEMPORARY_EXIT')return[];const end=movements.slice(index+1).find(item=>item.type==='TEMPORARY_RETURN'||item.type==='CHECK_OUT');return[{day,movement,end:end??null,duration:end?minutes(movement.effectiveAt,end.effectiveAt):null}];});});}
  private dayDurationDetails(days:InternalDay[]){return days.flatMap(day=>{const movements=day.movements.filter(item=>item.included).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt));const entry=movements.find(item=>item.type==='CHECK_IN');const exit=movements.findLast(item=>item.type==='CHECK_OUT');if(!entry||!exit)return[];const total=minutes(entry.effectiveAt,exit.effectiveAt);const intervals=this.temporaryIntervals([day]);const allKnown=intervals.every(item=>item.duration!==null);const temporary=allKnown?intervals.reduce((sum,item)=>sum+(item.duration??0),0):null;return[{day,total,temporary,withoutTemporary:temporary===null?null:Math.max(0,total-temporary)}];});}

  async reportRows(type:ReportType,filters:ReportFilters){const data=await this.dataset(filters,filters.view);const base=data.days.filter(day=>day.calendar.category!=='FUTURE');const rows:ReportRow[]=[];
    const push=(value:Omit<ReportRow,'reportType'>)=>{const row=reportRowSchema.parse({...value,reportType:type});if(filters.classification&&row.classification!==filters.classification)return;if(filters.interventionAction&&row.interventionAction!==filters.interventionAction)return;rows.push(row);};
    const common=(day:InternalDay)=>({employeeId:day.calendar.employeeId,employeeNumber:day.calendar.employeeNumber,employeeName:day.calendar.employeeName,workDate:day.calendar.localDate,laborStatus:day.calendar.laborStatus,scheduleId:day.calendar.scheduleId,scheduleName:day.calendar.scheduleName,zoneId:day.zoneId,dayStatus:day.calendar.effectiveStatus,category:day.calendar.category,hasInterventions:day.calendar.hasInterventions});
    if(type==='ATTENDANCE')for(const day of base){const duration=this.dayDurationDetails([day])[0]??null;push({rowId:`day:${day.calendar.employeeId}:${day.calendar.localDate}`,...common(day),movementType:null,classification:null,effectiveAt:null,endAt:null,durationMinutes:duration?.total??null,temporaryDurationMinutes:duration?.temporary??null,durationWithoutTemporaryMinutes:duration?.withoutTemporary??null,durationKnown:duration!==null,origin:null,interventionAction:null,reason:day.calendar.category==='JUSTIFIED'?day.interventions.find(item=>item.action==='JUSTIFY')?.reason??null:null,actorUserId:null,actorName:null});}
    if(type==='PUNCTUALITY')for(const day of base)for(const movement of day.movements.filter(item=>item.included&&(item.type==='CHECK_IN'||item.type==='CHECK_OUT'))){push({rowId:`movement:${movement.id}`,...common(day),movementType:movement.type,classification:this.classification(day,movement),effectiveAt:movement.effectiveAt,endAt:null,durationMinutes:null,temporaryDurationMinutes:null,durationWithoutTemporaryMinutes:null,durationKnown:false,origin:movement.origin,interventionAction:null,reason:movement.reason,actorUserId:null,actorName:null});}
    if(type==='TEMPORARY_EXITS')for(const interval of this.temporaryIntervals(base)){push({rowId:`temporary:${interval.movement.id}`,...common(interval.day),movementType:interval.movement.type,classification:null,effectiveAt:interval.movement.effectiveAt,endAt:interval.end?.effectiveAt??null,durationMinutes:interval.duration,temporaryDurationMinutes:interval.duration,durationWithoutTemporaryMinutes:null,durationKnown:interval.duration!==null,origin:interval.movement.origin,interventionAction:null,reason:interval.movement.reason,actorUserId:null,actorName:null});}
    if(type==='INCIDENTS')for(const day of base.filter(item=>['WORKDAY_NO_RECORD','JUSTIFIED','INVALIDATED'].includes(item.calendar.category)||item.calendar.effectiveStatus==='INCOMPLETE')){const intervention=day.interventions.at(-1);push({rowId:`incident:${day.calendar.employeeId}:${day.calendar.localDate}`,...common(day),movementType:null,classification:null,effectiveAt:null,endAt:null,durationMinutes:null,temporaryDurationMinutes:null,durationWithoutTemporaryMinutes:null,durationKnown:false,origin:null,interventionAction:intervention?.action??null,reason:intervention?.reason??null,actorUserId:intervention?.actor_user_id??null,actorName:intervention?.actor_name??null});}
    if(type==='INTERVENTIONS')for(const day of base)for(const intervention of day.interventions){push({rowId:`intervention:${intervention.id}`,...common(day),movementType:null,classification:null,effectiveAt:intervention.recorded_at.toISOString(),endAt:null,durationMinutes:null,temporaryDurationMinutes:null,durationWithoutTemporaryMinutes:null,durationKnown:false,origin:'ADMINISTRATIVE',interventionAction:intervention.action,reason:intervention.reason,actorUserId:intervention.actor_user_id,actorName:intervention.actor_name});}
    return{...data,rows};
  }

  async report(type:ReportType,query:ReportListQuery){const data=await this.reportRows(type,query);const start=(query.page-1)*query.pageSize;return reportListResponseSchema.parse({reportType:type,view:query.view,from:query.from,to:query.to,timezone:data.timezone,generatedAt:data.generatedAt,items:data.rows.slice(start,start+query.pageSize),page:query.page,pageSize:query.pageSize,total:data.rows.length});}
}
