import {closing} from '../overtime/service.js';
import {syncReminders} from '../push/reminders.js';
import type { Logger } from 'pino';
import type { Pool, QueryResultRow } from 'pg';
import { z } from 'zod';

import type { IntegrityEventService } from '../integrity/event-service.js';

const payloadSchema=z.object({attendanceDayId:z.uuid()}).strict();
interface JobRow extends QueryResultRow{id:string;logical_key:string;attempts:number;payload:unknown}
interface DayRow extends QueryResultRow{revision:number;id:string;employee_id:string;status:string;cutoff_at:Date;schedule_assignment_id:string;schedule_assignment_hash:string;schedule_version_id:string;schedule_version_hash:string;settings_version_id:string;settings_version_hash:string;zone_id:string;}

export class AttendanceAutoCloseScheduler{
  private timer:NodeJS.Timeout|undefined;private running=false;
  get isRunning() { return this.running; }

  constructor(private readonly pool:Pool,private readonly integrity:IntegrityEventService,private readonly logger:Logger,private readonly pollIntervalMs:number){}
  private async claim(){const result=await this.pool.query<JobRow>(`with candidate as(select id from jobs where kind='ATTENDANCE_AUTO_CLOSE' and run_at<=now() and(state='PENDING' or(state='RUNNING' and lease_until<now()))order by run_at,id for update skip locked limit 1)update jobs j set state='RUNNING',attempts=attempts+1,lease_until=now()+interval '5 minutes',updated_at=now(),last_error=null from candidate where j.id=candidate.id returning j.id,j.attempts,j.logical_key,j.payload`);return result.rows[0]??null;}
  private async complete(job:JobRow){await this.pool.query(`update jobs set state='COMPLETED',completed_at=now(),lease_until=null,updated_at=now(),last_error=null where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts]);}
  async runOnce(){const job=await this.claim();if(!job)return false;try{const payload=payloadSchema.parse(job.payload);const day=(await this.pool.query<DayRow>('select * from attendance_days where id=$1',[payload.attendanceDayId])).rows[0];if(!day||day.status!=='OPEN'){await this.complete(job);return true;}
    const overtime=await closing(this.pool,day.id,day.cutoff_at);
    if(!!overtime!==job.logical_key.startsWith('overtime-close:')){await this.complete(job);return true}
    await this.integrity.append({eventType:overtime?'OVERTIME_AUTO_CLOSED':'SESSION_AUTO_CLOSED',employeeId:day.employee_id,effectiveAt:day.cutoff_at,actor:{type:'SYSTEM',userId:null},source:'JOB',references:[{type:'SCHEDULE_ASSIGNMENT',id:day.schedule_assignment_id,hash:day.schedule_assignment_hash},{type:'SCHEDULE_VERSION',id:day.schedule_version_id,hash:day.schedule_version_hash},{type:'WORKFORCE_SETTINGS_VERSION',id:day.settings_version_id,hash:day.settings_version_hash},{type:'ZONE',id:day.zone_id,hash:null}],data:{attendanceDayId:day.id,...(overtime?{overtime,reason:'OVERTIME_LIMIT'}:{reason:'SCHEDULE_CUTOFF'})}},async(client,event)=>{
      const locked=(await client.query<DayRow>('select * from attendance_days where id=$1 for update',[day.id])).rows[0];if(!locked||locked.status!=='OPEN'||locked.cutoff_at.getTime()!==day.cutoff_at.getTime())throw new Error('ATTENDANCE_CLOSE_OBSOLETE');
      if(locked.revision!==day.revision)throw new Error('CLOSE_RETRY');
      if(overtime)await client.query("update attendance_overtime_periods set status='AUTO_CLOSED',ended_at=$2,recognized_minutes=$3,permission_minutes=$4,closing_event_id=$5 where id=$1",[overtime.periodId,day.cutoff_at,overtime.recognizedMinutes,overtime.permissionMinutes,event.payload.eventId]);
      await client.query(`update attendance_days set status='INCOMPLETE',operational_state='OUTSIDE',closed_at=$2,revision=revision+1,updated_at=$3 where id=$1`,[day.id,day.cutoff_at,event.payload.recordedAt]);
      await syncReminders(client,day.id);
      await client.query(`insert into attendance_event_refs(event_id,attendance_day_id,movement_id,event_kind,effective_at,recorded_at)values($1,$2,null,'AUTO_CLOSE',$3,$4)`,[event.payload.eventId,day.id,day.cutoff_at,event.payload.recordedAt]);
      const finished=await client.query(`update jobs set state='COMPLETED',completed_at=now(),lease_until=null,updated_at=now(),last_error=null where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts]);
      if(!finished.rowCount)throw new Error('ATTENDANCE_CLOSE_OBSOLETE');
    });return true;
  }catch(error){if(error instanceof Error&&error.message==='ATTENDANCE_CLOSE_OBSOLETE'){await this.complete(job);return true;}await this.pool.query(`update jobs set state='PENDING',run_at=now()+interval '1 minute',lease_until=null,updated_at=now(),last_error='ATTENDANCE_CLOSE_FAILED' where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts]);this.logger.error({err:error instanceof Error?{name:error.name}:{name:'UnknownError'}},'Falló el cierre automático de jornada');return false;}}
  start(){if(this.timer)return;const tick=async()=>{if(this.running)return;this.running=true;try{let processed=true;while(processed && this.timer)processed=await this.runOnce();}catch{this.logger.error("Error de conexión del programador")}finally{this.running=false}};this.timer=setInterval(()=>void tick(),this.pollIntervalMs);this.timer.unref();void tick();}
  stop(){if(this.timer)clearInterval(this.timer);this.timer=undefined;}
}
