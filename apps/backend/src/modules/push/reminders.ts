import {reminderDefaults,reminderSettingsSchema,type PushMessage} from '@checador/contracts';
import type {PoolClient,Pool} from 'pg';
import {mealWindow} from '../attendance/meal.js';

export type Kind=PushMessage['type'];
type Reminder={type:Kind;run:number;expires:number;title:string;body:string};
type Day={employee_id:string;date:string;timezone:string;content:unknown;scheduled_end_at:Date;operational_state:string;active:boolean;started:boolean};
export async function reminders(db:PoolClient|Pool,id:string){
 const d=(await db.query<Day>(`select d.*,d.work_date::text date,i.timezone,s.content,
 (select status='ACTIVE' from employee_status_versions where employee_id=d.employee_id and effective_from<=now() order by effective_from desc,recorded_at desc,id desc limit 1) active,
 exists(select from attendance_movements where attendance_day_id=d.id and movement_type='MEAL_START') started
 from attendance_days d join settings_versions s on s.id=d.settings_version_id cross join installation i
 where d.id=$1 and d.status='OPEN' and d.cutoff_at>now()`,[id])).rows[0];
 const items:Reminder[]=[];
 if(!d)return items;
 const config=reminderSettingsSchema.parse({...reminderDefaults,...reminderSettingsSchema.partial().parse(d.content)});
 const hour=(t:Date)=>new Intl.DateTimeFormat('es-MX',{hourCycle:'h23',hour:'2-digit',minute:'2-digit',timeZone:d.timezone}).format(t);
 const {start,end}=await mealWindow(db,d.employee_id,d.date);
 if(start&&end){
  if(config.mealStartReminderEnabled&&d.active&&!d.started&&(d.operational_state==='WORKING'||Date.now()<+start))
   items.push({type:'MEAL_START_REMINDER',run:+start,expires:Math.min(+start+300000,+end),title:'Es hora de comer',body:'Registra el inicio de tu comida. Regresa a las '+hour(end)+'.'});
  if(config.mealReturnReminderEnabled&&d.operational_state==='ON_MEAL')
   items.push({type:'MEAL_RETURN_REMINDER',run:Math.max(+start,+end-config.mealReturnReminderMinutes*60000),expires:+end,title:'Tu comida está por terminar',body:'Recuerda registrar tu regreso a las '+hour(end)+'.'});
 }
 if(config.checkOutReminderEnabled)items.push({type:'CHECK_OUT_REMINDER',run:+d.scheduled_end_at-config.checkOutReminderMinutes*60000,expires:+d.scheduled_end_at,title:'Tu jornada está por terminar',body:'Tu horario finaliza a las '+hour(d.scheduled_end_at)+'. Recuerda registrar tu salida.'});
 return items;
}
export async function syncReminders(db:PoolClient|Pool,id:string){
 const items=await reminders(db,id);
 const types=items.map(i=>i.type);
 await db.query(`update jobs set state='COMPLETED',completed_at=now(),lease_until=null where kind='PUSH_REMINDER' and payload->>'day'=$1 and state='PENDING' and not(payload->>'type'=any($2::text[]))`,[id,types]);
 await db.query(`update push_deliveries set status='CANCELLED',updated_at=now() where attendance_day_id=$1 and status in ('PENDING','RETRY') and not(notification_type=any($2::text[]))`,[id,types]);
 for(const item of items)await db.query(`insert into jobs(kind,logical_key,payload,run_at)
 values('PUSH_REMINDER',$1,$2,greatest(now(),$3::timestamptz)) on conflict(logical_key) do nothing`,
 ['push:'+id+':'+item.type,{day:id,type:item.type},new Date(item.run)]);
}
export async function queueDelivery(db:PoolClient,sub:string,day:string|null,type:Kind,expires:Date){
 await db.query(`with created as(insert into push_deliveries(subscription_id,attendance_day_id,notification_type,scheduled_at,expires_at)
 values($1,$2,$3,now(),$4) on conflict do nothing returning id)
 insert into jobs(kind,logical_key,payload,run_at) select 'PUSH_DELIVERY','deliver:'||id,jsonb_build_object('delivery',id),now() from created`,[sub,day,type,expires]);
}
