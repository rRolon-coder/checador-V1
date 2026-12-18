import type {Pool} from 'pg';
import type {Logger} from 'pino';
import {pushMessageSchema} from '@checador/contracts';
import type {Environment} from '../../config/env.js';
import {provider,type PushProvider,type Target} from './provider.js';
import {transaction,revokeSql} from './routes.js';
import {reminders,queueDelivery,syncReminders,type Kind} from './reminders.js';

type Job={id:string;attempts:number;payload:{day:string;type:Kind;delivery?:string}};
type Delivery=Target&{subscription_id:string;attendance_day_id:string|null;notification_type:Kind;expires_at:Date;valid:boolean};
export class PushScheduler{
 private timer?:NodeJS.Timeout;
 isRunning=false;
 private stopped=false;
 constructor(private pool:Pool,private env:Environment,private logger:Logger,private sender:PushProvider=provider(env)){}
 start(){
  let recovered=false;
  const tick=async()=>{
   if(this.isRunning||this.stopped)return;
   this.isRunning=true;
   try{
    if(!recovered){
     const days=await this.pool.query<{id:string}>("select id from attendance_days where status='OPEN'");
     for(const day of days.rows)await transaction(this.pool,db=>syncReminders(db,day.id));
     recovered=true;
    }
    for(let n=0;n<100&&!this.stopped;n++)if(!await this.runOnce())break;
   }catch{this.logger.error('Error al procesar avisos push')}finally{this.isRunning=false}
  };
  this.timer=setInterval(()=>void tick(),this.env.PUSH_POLL_INTERVAL_MS??10000);
  void tick();
 }
 stop(){this.stopped=true;clearInterval(this.timer)}
 async runOnce(){
  const job=(await this.pool.query<Job>(`with candidate as(select id from jobs where kind in ('PUSH_REMINDER','PUSH_DELIVERY') and run_at<=now()
   and (state='PENDING' or (state='RUNNING' and lease_until<now())) order by run_at limit 1 for update skip locked)
   update jobs set state='RUNNING',attempts=attempts+1,lease_until=now()+interval '60 seconds',updated_at=now()
   where id in(select id from candidate) returning id,payload,attempts`)).rows[0];
  if(!job)return false;
  const {day,type,delivery}=job.payload;
  const finish=async(status:string,retry?:number,code?:string)=>transaction(this.pool,async db=>{
   const result=await db.query(`update jobs set state=case when $3::int is null then 'COMPLETED'::job_state else 'PENDING'::job_state end,
    completed_at=case when $3::int is null then now() end,run_at=coalesce(now()+$3*interval '1 second',run_at),lease_until=null,last_error=$4,updated_at=now()
    where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts,retry??null,code??null]);
   if(delivery&&result.rowCount){
    await db.query(`update push_deliveries set status=$2,updated_at=now(),last_error_code=$3,
     accepted_at=case when $2='ACCEPTED' then now() end where id=$1 and status not in ('CANCELLED','ACCEPTED')`,[delivery,status,code??null]);
    if(status==='ACCEPTED')await db.query('update push_subscriptions set last_success_at=now() where id=(select subscription_id from push_deliveries where id=$1)',[delivery]);
   }
  });
  if(!delivery){
   const r=(await reminders(this.pool,day)).find(i=>i.type===type);
   if(r&&r.run<=Date.now()&&Date.now()<r.expires){
    await transaction(this.pool,async db=>{
     const subs=await db.query<{id:string}>(`select s.id from push_subscriptions s join attendance_days d on d.employee_id=s.employee_id where d.id=$1 and s.enabled`,[day]);
     for(const sub of subs.rows)await queueDelivery(db,sub.id,day,type,new Date(r.expires));
    });
   }
   await finish('COMPLETED');
   return true;
  }
  const d=(await this.pool.query<Delivery>(`select d.*,s.endpoint,s.auth,s.p256dh,
    (s.enabled and s.updated_at<=d.created_at and (s.expires_at is null or s.expires_at>now()) and u.enabled and not u.must_change_password
    and exists(select from user_roles where user_id=u.id and role='EMPLOYEE')
    and exists(select from employees e where e.id=s.employee_id and e.user_id=s.user_id)
    and (d.attendance_day_id is null or exists(select from attendance_days a where a.id=d.attendance_day_id and a.employee_id=s.employee_id))) valid
    from push_deliveries d join push_subscriptions s on s.id=d.subscription_id join users u on u.id=s.user_id
    where d.id=$1 and d.status in ('PENDING','PROCESSING','RETRY')`,[delivery])).rows[0];
  if(!d?.valid){await finish('CANCELLED');return true}
  const r=d.attendance_day_id?(await reminders(this.pool,d.attendance_day_id)).find(i=>i.type===d.notification_type):
   {title:'Checador',body:'Las notificaciones están activadas.'};
  const ttl=Math.floor((+d.expires_at-Date.now())/1000);
  if(!r||ttl<1){await finish(ttl<1?'EXPIRED':'CANCELLED');return true}
  const message=pushMessageSchema.parse({version:1,type:d.notification_type,title:r.title,body:r.body,url:'/attendance',tag:delivery,expiresAt:d.expires_at.toISOString()});
  const taken=await this.pool.query("update push_deliveries set attempts=attempts+1,status='PROCESSING',updated_at=now() where id=$1 and status in ('PENDING','RETRY','PROCESSING')",[delivery]);
  if(!taken.rowCount){await finish('CANCELLED');return true}
  try{await this.sender.send({endpoint:d.endpoint,p256dh:d.p256dh,auth:d.auth},message,ttl)}
  catch(error){
   const e=error as {statusCode?:number;headers?:Record<string,string>};
   const status=Number(e?.statusCode)||0;
   if(status===404||status===410)await this.pool.query(revokeSql+'id=$1 and updated_at<=(select created_at from push_deliveries where id=$2)',[d.subscription_id,delivery]);
   const header=e?.headers?.['retry-after'];
   const delay=Math.max(15*2**(job.attempts-1),header?Number(header)||Math.ceil((Date.parse(header)-Date.now())/1000)||0:0);
   const retry=(!status||status>=500||status===429||status===408)&&job.attempts<(this.env.PUSH_MAX_ATTEMPTS??5)&&delay<ttl;
   await finish(retry?'RETRY':'FAILED',retry?delay:undefined,'PUSH_'+status);
   this.logger.warn({status,retry},'Fallo de envío push');
   return true;
  }
  await finish('ACCEPTED');
  return true;
 }
}
