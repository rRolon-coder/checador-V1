import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {verifyHashSignature} from '../../dist/modules/integrity/crypto.js';
import {AttendanceService} from '../../dist/modules/attendance/attendance-service.js';
import {queueDelivery} from '../../dist/modules/push/reminders.js';
import {prepareHistoricalVersion} from '../../dist/modules/phase3/historical.js';

export const marker={eventType:'RELIABILITY_TEST',actor:{type:'SYSTEM',userId:null},source:'SYSTEM',data:{}};
export async function chain(db){
 const events=(await db.query('select * from integrity_events join signing_keys using(key_id) order by sequence')).rows;
 let hash='0'.repeat(64);
 for(const [i,e] of events.entries()){
  assert.equal(e.sequence,String(i+1));
  assert.equal(e.previous_hash,hash);
  assert.equal(JSON.parse(e.canonical_payload).previousHash,hash);
  assert(verifyHashSignature(e.canonical_payload,e.event_hash,e.signature,e.public_key));
  hash=e.event_hash;
 }
 const head=(await db.query('select * from chain_head')).rows[0];
 assert.equal(head.last_hash,hash);
 assert.equal(head.last_sequence,String(events.length));
 return head;
}
export async function account(db,role){
 const id=randomUUID();
 await db.query("insert into users(id,username,display_name,password_hash,enabled,must_change_password) values($1,$2,'Fixture','unused',true,false)",[id,'test'+id.slice(0,12)]);
 await db.query('insert into user_roles(user_id,role)values($1,$2)',[id,role]);
 return id;
}
export async function fixture({db,actor,employees,events,settings}){
 const [a,b]=(await db.query('select id from employees order by employee_number')).rows;
 const user=await account(db,'EMPLOYEE');
 await employees.linkAccount(actor,a.id,user);
 const attendance=new AttendanceService(db,events);
 const location={latitude:19.43,longitude:-99.13,accuracyMeters:5};
 const move=(date,type,time,key=randomUUID(),point=location)=>attendance.registerWeb(a.id,user,key,
  {type,location:point,...type==='TEMPORARY_EXIT'?{reason:'test'}:{}},new Date(date+'T'+time+':00-06:00'));
 async function push(){
  const id=randomUUID();
  await db.query("insert into push_subscriptions(id,user_id,employee_id,browser_hash,endpoint_hash,endpoint,p256dh,auth)values($1,$2,$3,$4,$4,'https://example.invalid','fake','fake')",[id,user,a.id,randomUUID()]);
  await queueDelivery(db,id,null,'TEST',new Date(Date.now()+300000));
  return id;
 }
 async function overtime(){
  await settings.setWorkforce(actor,{weeklyOvertimeLimitMinutes:480,entryLateMinutes:10,exitEarlyMinutes:10,cutoffGraceMinutes:120});
  const rate=randomUUID(),nonce=randomUUID().replaceAll('-','').repeat(2),date='2030-01-01';
  const version=prepareHistoricalVersion('OVERTIME_RATE',rate,date,{currency:'MXN',hourlyRate:'100.00',nonce});
  await events.append({eventType:'OVERTIME_RATE_CHANGED',source:'ADMIN',actor:{type:'USER',userId:actor},effectiveAt:new Date(date+'T06:00Z'),references:[{type:'OVERTIME_RATE_COMMITMENT',id:rate,hash:version.contentHash}],data:{}},async(c,e)=>{
   await c.query('insert into overtime_rate_versions(id,event_id,actor_id,recorded_at,effective_from_date,cents,nonce,commitment)values($1,$2,$3,$4,$5,10000,$6,$7)',[rate,e.payload.eventId,actor,e.payload.recordedAt,date,nonce,version.contentHash]);
  });
  const id=randomUUID(),at=new Date();
  const v=prepareHistoricalVersion('OVERTIME_AUTHORIZATION',id,at.toISOString(),{employeeId:a.id,overtimeEnabled:true});
  await events.append({eventType:'OVERTIME_AUTHORIZATION_CHANGED',employeeId:a.id,actor:{type:'USER',userId:actor},source:'ADMIN',effectiveAt:at,references:[{type:'OVERTIME_AUTHORIZATION',id,hash:v.contentHash}],data:{overtimeEnabled:true}},async(client,e)=>{
   await client.query('insert into employee_overtime_authorization_versions(id,event_id,actor_id,recorded_at,employee_id,enabled,effective_from,canonical_content,content_hash)values($1,$2,$3,$4,$5,true,$6,$7,$8)',[id,e.payload.eventId,actor,e.payload.recordedAt,a.id,at,v.canonicalContent,v.contentHash]);
  });
 }
 return {employeeId:a.id,other:b.id,user,move,push,overtime,location,attendance};
}
