import {limitAt,summarize,validateSchedules} from './weekly.js';
import { randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import {
  assignedEmployeeListResponseSchema,
  scheduleAssignmentHistoryResponseSchema,
  scheduleHistoryResponseSchema,
  scheduleListResponseSchema,
  scheduleSchema,
  scheduleVersionSchema,
  type CreateScheduleRequest,
  type CreateScheduleVersionRequest,
  type ScheduleDay,
} from '@checador/contracts';
import type { Pool, PoolClient,QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { recordActivity } from '../activity/activity.js';
import type { IntegrityEventService } from '../integrity/event-service.js';
import { formatLocalDate,getInstallationTimezone, isPgError, prepareHistoricalVersion } from '../phase3/historical.js';

interface ScheduleVersionRow extends QueryResultRow{id:string;schedule_id:string;version:number;name:string;enabled:boolean;effective_from_date:string|Date;recorded_at:Date;actor_id:string|null;content_hash:string}
interface ScheduleListRow extends QueryResultRow{id:string;created_at:Date;version_id:string|null}
interface ScheduleDayRow extends QueryResultRow{weekday:number;isWorkday:boolean;startTime:string|null;endTime:string|null}
interface AssignmentHistoryRow extends QueryResultRow{id:string;employeeId:string;scheduleId:string|null;action:'ASSIGN'|'UNASSIGN';effectiveFromDate:string|Date;recordedAt:Date;actorId:string|null;contentHash:string}
interface AssignmentRow extends QueryResultRow{id:string;schedule_id:string|null;action:'ASSIGN'|'UNASSIGN';content_hash:string}
interface AssignedEmployeeRow extends QueryResultRow{employeeId:string;employeeNumber:string;fullName:string;assignmentId:string}

export class ScheduleService {
  constructor(private readonly pool: Pool, private readonly integrity: IntegrityEventService) {}

  private async localDate(offsetDays: number): Promise<string> {
    const timezone = await getInstallationTimezone(this.pool);
    return Temporal.Now.instant().toZonedDateTimeISO(timezone).toPlainDate().add({ days: offsetDays }).toString();
  }
  private async localMidnight(localDate:string):Promise<Date>{
    const timezone=await getInstallationTimezone(this.pool);
    const instant=Temporal.PlainDate.from(localDate).toZonedDateTime({timeZone:timezone,plainTime:Temporal.PlainTime.from('00:00')}).toInstant();
    return new Date(instant.epochMilliseconds);
  }

  private async mapVersion(database: Pool | PoolClient, row: ScheduleVersionRow) {
    const days = await database.query<ScheduleDayRow>('select weekday,is_workday "isWorkday",to_char(start_time,\'HH24:MI\') "startTime",to_char(end_time,\'HH24:MI\') "endTime",meal_start_time::varchar(5) "mealStartTime",meal_end_time::varchar(5) "mealEndTime" from schedule_version_days where version_id=$1 order by weekday', [row.id]);
    return scheduleVersionSchema.parse({
      id: row.id, scheduleId: row.schedule_id, version: row.version, name: row.name, enabled: row.enabled,
      effectiveFromDate: formatLocalDate(row.effective_from_date), recordedAt: row.recorded_at.toISOString(), actorId: row.actor_id,
      contentHash: row.content_hash, days: days.rows,summary:summarize(days.rows,await limitAt(database,formatLocalDate(row.effective_from_date)!)),
    });
  }

  async preview(days:ScheduleDay[],initial:boolean){return summarize(days,await limitAt(this.pool,await this.localDate(initial?0:1)))}
  async list(page: number, pageSize: number, search?: string, enabled?: boolean) {
    const values: unknown[] = []; const conditions: string[] = [];
    if (search) { values.push(`%${search}%`); conditions.push(`sv.name ilike $${values.length}`); }
    if (enabled !== undefined) { values.push(enabled); conditions.push(`sv.enabled=$${values.length}`); }
    const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
    const base = `from schedules s left join lateral(select * from schedule_versions where schedule_id=s.id and effective_from_date<=(now() at time zone (select timezone from installation limit 1))::date order by effective_from_date desc,version desc limit 1) sv on true ${where}`;
    const count = await this.pool.query<{ total: string }>(`select count(*)::text total ${base}`, values);
    values.push(pageSize, (page - 1) * pageSize);
    const rows = await this.pool.query<ScheduleListRow>(`select s.id,s.created_at,sv.id version_id ${base} order by sv.name nulls last,s.id limit $${values.length - 1} offset $${values.length}`, values);
    const items = await Promise.all(rows.rows.map(async (row) => scheduleSchema.parse({ id: row.id, createdAt: row.created_at.toISOString(), currentVersion: row.version_id ? await this.getVersion(row.version_id) : null })));
    return scheduleListResponseSchema.parse({ items, page, pageSize, total: Number(count.rows[0]?.total ?? 0) });
  }

  async get(scheduleId: string) {
    const schedule = await this.pool.query<{ id: string; created_at: Date }>('select id,created_at from schedules where id=$1', [scheduleId]);
    const row = schedule.rows[0]; if (!row) throw new ApiError(404, 'SCHEDULE_NOT_FOUND', 'El horario no existe.');
    const version = await this.pool.query<ScheduleVersionRow>('select * from schedule_versions where schedule_id=$1 and effective_from_date<=(now() at time zone (select timezone from installation limit 1))::date order by effective_from_date desc,version desc limit 1', [scheduleId]);
    return scheduleSchema.parse({ id: row.id, createdAt: row.created_at.toISOString(), currentVersion: version.rows[0] ? await this.mapVersion(this.pool, version.rows[0]) : null });
  }

  private async getVersion(versionId: string) {
    const result = await this.pool.query<ScheduleVersionRow>('select * from schedule_versions where id=$1', [versionId]);
    if (!result.rows[0]) throw new Error('Schedule version missing');
    return this.mapVersion(this.pool, result.rows[0]);
  }

  async history(scheduleId: string) {
    await this.get(scheduleId);
    const result = await this.pool.query<ScheduleVersionRow>('select * from schedule_versions where schedule_id=$1 order by effective_from_date desc,version desc', [scheduleId]);
    return scheduleHistoryResponseSchema.parse({ items: await Promise.all(result.rows.map((row) => this.mapVersion(this.pool, row))) });
  }

  async create(actorId: string, input: CreateScheduleRequest) {
    const scheduleId = randomUUID();
    return this.createVersionInternal(actorId, scheduleId, { ...input, enabled: true }, true);
  }

  async createVersion(actorId: string, scheduleId: string, input: CreateScheduleVersionRequest) {
    if (!(await this.pool.query('select 1 from schedules where id=$1', [scheduleId])).rows[0]) throw new ApiError(404, 'SCHEDULE_NOT_FOUND', 'El horario no existe.');
    return this.createVersionInternal(actorId, scheduleId, input, false);
  }

  async deactivate(actorId: string, scheduleId: string) {
    const current = await this.get(scheduleId);
    if (!current.currentVersion) throw new ApiError(409, 'SCHEDULE_VERSION_MISSING', 'El horario no tiene una versión vigente.');
    return this.createVersion(actorId, scheduleId, { name: current.currentVersion.name, days: current.currentVersion.days, enabled: false });
  }

  private async createVersionInternal(actorId: string, scheduleId: string, input: CreateScheduleVersionRequest, initial: boolean) {
    const versionId = randomUUID(); const effectiveDate = await this.localDate(initial ? 0 : 1);
    const numberResult = await this.pool.query<{ next: number }>('select coalesce(max(version),0)+1 next from schedule_versions where schedule_id=$1', [scheduleId]);
    const versionNumber = numberResult.rows[0]?.next ?? 1;
    const content = { scheduleId, version: versionNumber, name: input.name, enabled: input.enabled, days: input.days.map(d=>({...d,mealStartTime:d.mealStartTime??null,mealEndTime:d.mealEndTime??null})).sort((a,b) => a.weekday-b.weekday) };
    const version = prepareHistoricalVersion('SCHEDULE_VERSION', versionId, effectiveDate, content);
    try {
      await this.integrity.append({ eventType: initial ? 'SCHEDULE_CREATED' : 'SCHEDULE_VERSION_CREATED', actor: { type: 'USER', userId: actorId }, source: 'ADMIN', references: [{ type: 'SCHEDULE_VERSION', id: versionId, hash: version.contentHash }], data: { scheduleId, version: versionNumber }, effectiveAt: await this.localMidnight(effectiveDate) }, async (client, event) => {
        if (initial) await client.query('insert into schedules(id) values($1)', [scheduleId]);
        await client.query(`insert into schedule_versions(id,schedule_id,version,name,enabled,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)`, [versionId,scheduleId,versionNumber,input.name,input.enabled,effectiveDate,event.payload.recordedAt,actorId,JSON.stringify(content),version.canonicalContent,version.contentHash,event.payload.eventId]);
        for (const day of input.days) await client.query('insert into schedule_version_days(version_id,weekday,is_workday,start_time,end_time,meal_start_time,meal_end_time) values($1,$2,$3,$4,$5,$6,$7)', [versionId,day.weekday,day.isWorkday,day.startTime,day.endTime,day.mealStartTime??null,day.mealEndTime??null]);
        if(input.enabled){await validateSchedules(client,effectiveDate,await limitAt(client,effectiveDate),scheduleId);if(initial){const tomorrow=await this.localDate(1);await validateSchedules(client,tomorrow,await limitAt(client,tomorrow),scheduleId)}}
        await recordActivity(client,{ actorId,action:'SCHEDULE_CHANGED',targetRef:scheduleId,metadata:{version:versionNumber,effectiveFromDate:effectiveDate} });
      });
    } catch (error) { if (isPgError(error,'23505')) throw new ApiError(409,'SCHEDULE_VERSION_CONFLICT','Ya existe una versión para esa vigencia.'); throw error; }
    return this.getVersion(versionId);
  }

  async assign(actorId: string, employeeId: string, scheduleId: string | null) {
    const employee = await this.pool.query('select 1 from employees where id=$1',[employeeId]); if(!employee.rows[0]) throw new ApiError(404,'EMPLOYEE_NOT_FOUND','El trabajador no existe.');
    if(scheduleId && !(await this.pool.query('select 1 from schedules where id=$1',[scheduleId])).rows[0]) throw new ApiError(404,'SCHEDULE_NOT_FOUND','El horario no existe.');
    const prior = await this.pool.query('select 1 from employee_schedule_assignments where employee_id=$1 limit 1',[employeeId]);
    const effectiveDate = await this.localDate(prior.rows[0] ? 1 : 0); const id=randomUUID(); const action=scheduleId?'ASSIGN':'UNASSIGN';
    const content={employeeId,scheduleId,action}; const version=prepareHistoricalVersion('SCHEDULE_ASSIGNMENT',id,effectiveDate,content);
    await this.integrity.append({eventType:scheduleId?'SCHEDULE_ASSIGNED':'SCHEDULE_UNASSIGNED',employeeId,actor:{type:'USER',userId:actorId},source:'ADMIN',references:[{type:'SCHEDULE_ASSIGNMENT',id,hash:version.contentHash},...(scheduleId?[{type:'SCHEDULE',id:scheduleId,hash:null}]:[])],data:{},effectiveAt:await this.localMidnight(effectiveDate)},async(client,event)=>{
      if(scheduleId)await validateSchedules(client,effectiveDate,await limitAt(client,effectiveDate),scheduleId);
      await client.query(`insert into employee_schedule_assignments(id,employee_id,schedule_id,action,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)`,[id,employeeId,scheduleId,action,effectiveDate,event.payload.recordedAt,actorId,JSON.stringify(content),version.canonicalContent,version.contentHash,event.payload.eventId]);
      await recordActivity(client,{actorId,action:'SCHEDULE_ASSIGNED',targetRef:employeeId,metadata:{action,effectiveFromDate:effectiveDate}});
    });
    return (await this.assignmentHistory(employeeId)).items[0];
  }

  async assignmentHistory(employeeId:string){
    const result=await this.pool.query<AssignmentHistoryRow>(`select id,employee_id "employeeId",schedule_id "scheduleId",action,effective_from_date "effectiveFromDate",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_schedule_assignments where employee_id=$1 order by effective_from_date desc,recorded_at desc`,[employeeId]);
    return scheduleAssignmentHistoryResponseSchema.parse({items:result.rows.map((row)=>({...row,effectiveFromDate:formatLocalDate(row.effectiveFromDate),recordedAt:row.recordedAt.toISOString()}))});
  }

  async assignedEmployees(scheduleId:string,page:number,pageSize:number){
    await this.get(scheduleId);
    const base=`from employees e join lateral(select * from employee_schedule_assignments where employee_id=e.id and effective_from_date<=(now() at time zone (select timezone from installation limit 1))::date order by effective_from_date desc,recorded_at desc,id desc limit 1)a on a.action='ASSIGN' and a.schedule_id=$1`;
    const count=await this.pool.query<{total:string}>(`select count(*)::text total ${base}`,[scheduleId]);
    const result=await this.pool.query<AssignedEmployeeRow>(`select e.id "employeeId",e.employee_number "employeeNumber",e.full_name "fullName",a.id "assignmentId" ${base} order by e.employee_number limit $2 offset $3`,[scheduleId,pageSize,(page-1)*pageSize]);
    return assignedEmployeeListResponseSchema.parse({items:result.rows,page,pageSize,total:Number(count.rows[0]?.total??0)});
  }

  async getForEmployeeDate(employeeId:string,localDate:string):Promise<{assignmentId:string;assignmentHash:string;versionId:string;versionHash:string;days:ScheduleDay[]}|null>{
    const assignment=await this.pool.query<AssignmentRow>(`select * from employee_schedule_assignments where employee_id=$1 and effective_from_date<=$2 order by effective_from_date desc,recorded_at desc,id desc limit 1`,[employeeId,localDate]);
    const row=assignment.rows[0]; if(!row||row.action!=='ASSIGN') return null;
    const version=await this.pool.query<ScheduleVersionRow>(`select * from schedule_versions where schedule_id=$1 and effective_from_date<=$2 order by effective_from_date desc,version desc limit 1`,[row.schedule_id,localDate]);
    const vr=version.rows[0]; if(!vr?.enabled) return null; const mapped=await this.mapVersion(this.pool,vr);
    return {assignmentId:row.id,assignmentHash:row.content_hash,versionId:vr.id,versionHash:vr.content_hash,days:mapped.days};
  }
}
