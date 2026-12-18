import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {SigningKeyService} from '../../dist/modules/integrity/key-service.js';
import {IntegrityEventService} from '../../dist/modules/integrity/event-service.js';
import {prepareHistoricalVersion} from '../../dist/modules/phase3/historical.js';
import {account,chain} from './common.mjs';

async function legacy(db,provider){
 const actor=await account(db,'ADMIN'),id=randomUUID(),scheduleId=randomUUID();
 const days=Array.from({length:7},(_,i)=>({weekday:i+1,isWorkday:true,startTime:'09:00',endTime:'15:00'}));
 const content={scheduleId,version:1,name:'Legacy',enabled:true,days};
 const v=prepareHistoricalVersion('SCHEDULE_VERSION',id,'2025-01-01',content);
 await new IntegrityEventService(db,provider).append({eventType:'SCHEDULE_CREATED',source:'ADMIN',actor:{type:'USER',userId:actor},references:[{type:'SCHEDULE_VERSION',id,hash:v.contentHash}],data:{scheduleId,version:1}},async(c,e)=>{
  await c.query('insert into schedules(id)values($1)',[scheduleId]);
  await c.query("insert into schedule_versions values($1,$2,1,'Legacy',true,'2025-01-01',$3,$4,$5,$6,$7,$8)",[id,scheduleId,e.payload.recordedAt,actor,content,v.canonicalContent,v.contentHash,e.payload.eventId]);
  await c.query("insert into schedule_version_days(version_id,weekday,is_workday,start_time,end_time) select $1,n,true,'09:00','15:00' from generate_series(1,7)n",[id]);
 });
}

export async function run({owner,dir,folder,connect,key,provider}){
 const journal=JSON.parse(readFileSync(join(folder,'meta/_journal.json')));
 const check=readFileSync('infrastructure/production/preflight-0011.sql','utf8');
 for(const n of [9,11,14,15,16,17,0,'blocked']){
  const name='upgrade_'+n;
  await owner.query('create database '+name);
  const admin=connect(name),db=connect(name,true);
  const apply=migrationsFolder=>migrate(drizzle(admin),{migrationsFolder});
  const path=join(dir,name);
  mkdirSync(join(path,'meta'),{recursive:true});
  const entries=journal.entries.slice(0,n==='blocked'?11:n+1);
  writeFileSync(join(path,'meta/_journal.json'),JSON.stringify({...journal,entries}));
  for(const {tag} of entries)copyFileSync(join(folder,tag+'.sql'),join(path,tag+'.sql'));
  if(n!==0)await apply(path);
  if(n==='blocked'){
   await admin.query("insert into whatsapp_inbox(message_id,sender_phone,message_at,message_type,normalized_payload,state) values('test','+15555550100',now(),'TEXT','{}','DEAD');insert into whatsapp_outbox(dedup_key,recipient_phone,message_type,payload)values('test','+15555550100','TEXT','{}');insert into jobs(kind,logical_key,run_at,payload)values('WHATSAPP_INBOX','test',now(),'{}')");
   assert.equal((await admin.query(check))[1].rowCount,3);
   await assert.rejects(apply(folder),e=>e.cause?.code==='P0001');
   assert.equal((await admin.query(check))[1].rowCount,3);
   continue;
  }
  let head;
  if(n){
   await new SigningKeyService(admin).initialize(key,'America/Mexico_City');
   await legacy(db,provider);
   head=await chain(db);
   if(n<17)await assert.rejects(db.query("select 'REVOKE_JUSTIFICATION'::public.attendance_intervention_action"));
   if(n===9)assert.equal((await admin.query(check))[1].rowCount,0);
  }
  await apply(folder);
  await apply(folder);
  assert.equal((await admin.query('select * from drizzle.__drizzle_migrations')).rowCount,journal.entries.length);
  await db.query("select 'REVOKE_JUSTIFICATION'::public.attendance_intervention_action");
  if(n){
   assert.deepEqual(await chain(db),head);
   assert.equal((await db.query('select * from schedule_version_days where meal_start_time is null and meal_end_time is null')).rowCount,7);
   assert.equal((await db.query('select * from attendance_overtime_periods')).rowCount,0);
   await assert.rejects(db.query('delete from schedule_versions'),{code:'42501'});
  }
 }
}
