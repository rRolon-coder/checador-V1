import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {pino} from 'pino';
import JSZip from 'jszip';
import {fixture,account,marker,chain} from './common.mjs';
import {CorrectionService} from '../../dist/modules/corrections/correction-service.js';
import {AttendanceAutoCloseScheduler} from '../../dist/modules/jobs/attendance-auto-close-scheduler.js';
import {IntegrityEventService} from '../../dist/modules/integrity/event-service.js';
import {generateEvidence} from '../../dist/modules/exports/package.js';

// Admit contenders one at a time, observing actual PostgreSQL lock waits before release.
async function race(owner,...actions){
 const lock=await owner.connect();
 const pending=[];
 try{
  await lock.query('begin');
  await lock.query('select * from chain_head for update');
  for(const action of actions){
   const result=action().then(value=>({value}),error=>({error}));
   pending.push(result);
   const until=Date.now()+8000;
   while(true){
    const {rowCount}=await owner.query("select pid from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query ilike '%chain_head%'");
    if(rowCount===pending.length)break;
    const early=await Promise.race([result,wait(10)]);
    if(early)throw early.error??Error('Unexpected early success');
    assert(Date.now()<until,'Missing chain lock waiter');
   }
  }
 }finally{
  await lock.query('rollback');
  lock.release();
  await Promise.all(pending);
 }
 return Promise.all(pending);
}
export async function run(ctx){
 const {owner,db,actor,events,employees,zone,zones,keys,fresh,checkpoints,provider}=ctx;
 const {move,overtime,employeeId,other,location,attendance}=await fixture(ctx);
 const corrections=new CorrectionService(db,events);
 const pair=(...actions)=>race(owner,...actions);
 const one=async(a,b)=>{
  const [winner,loser]=await pair(a,b);
  if(winner.error)throw winner.error;
  assert.equal(loser.error?.status,409,loser.error?.message);
  return winner.value;
 };
 const both=async(...actions)=>{
  const results=await pair(...actions);
  return results.map(r=>{if(r.error)throw r.error;return r.value});
 };
 await overtime();
 for(let i=0;i<5;i++){
  const date='2030-01-'+String(7+i).padStart(2,'0');
  const key=randomUUID();
  const send=(type,time,k)=>()=>move(date,type,time,k);
  const enter=send('CHECK_IN','09:25',key);
  const [first,second]=await both(enter,enter);
  assert.equal(first.receipt.movement.id,second.receipt.movement.id);
  assert.equal(Number(first.created)+Number(second.created),1);
  assert.equal((await enter()).created,false);
  await assert.rejects(move(date,'CHECK_IN','09:25',key,{...location,latitude:19.431}),{code:'IDEMPOTENCY_CONFLICT'});
  await one(send('TEMPORARY_EXIT','11:00'),send('CHECK_OUT','11:00'));
  const duplicate=(type,time)=>one(send(type,time),send(type,time));
  await duplicate('TEMPORARY_RETURN','11:15');
  await duplicate('MEAL_START','14:10');
  await duplicate('MEAL_END','15:00');
  await duplicate('OVERTIME_START','18:00');
  const exit=await duplicate('CHECK_OUT','18:20');
  const base={employeeId,workDate:date,reason:'fixture',expectedRevision:0,movementId:exit.receipt.movement.id};
  const correct=()=>corrections.intervene(actor,'CORRECT',{...base,changes:{effectiveAt:new Date(date+'T18:18:00-06:00').toISOString()}});
  const invalidate=()=>corrections.intervene(actor,'INVALIDATE',{...base,scope:'MOVEMENT'});
  await one(...(i%2?[invalidate,correct]:[correct,invalidate]));
 }
 assert.equal((await db.query('select * from attendance_overtime_periods where recognized_minutes=20')).rowCount,5);
 const close=()=>new AttendanceAutoCloseScheduler(db,events,pino({enabled:false}),60000).runOnce();
 for(const [date,type,manualFirst] of [['2030-01-14','CHECK_OUT',true],['2030-01-15','CHECK_OUT',false],['2030-01-16','OVERTIME_START',false],['2030-01-17','OVERTIME_START',true]]){
  const enter=()=>move(date,'CHECK_IN','09:00');
  await one(enter,enter);
  await db.query("update jobs set run_at=now() where kind='ATTENDANCE_AUTO_CLOSE' and payload->>'attendanceDayId' in(select id::text from attendance_days where work_date=$1)",[date]);
  const manual=()=>move(date,type,'18:00');
  if(manualFirst)await both(manual,close);
  else await one(close,manual);
  const day=(await db.query('select status from attendance_days where work_date=$1',[date])).rows[0];
  assert.equal(day.status,manualFirst?(type==='CHECK_OUT'?'COMPLETED':'OPEN'):'INCOMPLETE');
  if(day.status==='OPEN')await move(date,'CHECK_OUT','18:30');
 }
 const day='2030-01-19';
 await move(day,'CHECK_IN','09:25');
 await move(day,'CHECK_OUT','17:00');
 const base={employeeId,workDate:day,reason:'fixture'};
 const target=(await db.query("select m.id from attendance_movements m join attendance_days d on d.id=m.attendance_day_id where employee_id=$1 and work_date=$2 and movement_type='CHECK_IN'",[employeeId,day])).rows[0];
 const partial=await corrections.intervene(actor,'JUSTIFY',{...base,scope:'DAY',expectedRevision:0,incidents:[{type:'LATE_ENTRY',movementId:target.id}]});
 await one(()=>corrections.intervene(actor,'JUSTIFY',{...base,scope:'DAY',expectedRevision:1}),
  ()=>corrections.intervene(actor,'REVOKE_JUSTIFICATION',{...base,expectedRevision:1,justificationId:partial.interventions[0].id}));
 const effectiveAt=new Date('2030-01-18T15:00Z');
 await both(()=>move('2030-01-18','CHECK_IN','09:00'),()=>attendance.registerMovement({employeeId:other,type:'CHECK_IN',latitude:location.latitude,longitude:location.longitude,effectiveAt,receivedAt:effectiveAt}));
 const revoke=()=>zones.assign(actor,employeeId,zone.zoneId,'REVOKE');
 const [revoked,denied]=await pair(revoke,()=>move('2030-01-18','CHECK_OUT','18:00'));
 if(revoked.error)throw revoked.error;
 assert(denied.error?.status<500);
 await zones.assign(actor,employeeId,zone.zoneId,'GRANT');
 await one(()=>employees.changeStatus(actor,employeeId,{status:'SUSPENDED',reason:'test'}),()=>move('2030-01-18','TEMPORARY_EXIT','11:00'));
 const before=await chain(db);
 await assert.rejects(events.append(marker,c=>c.query('select 1/0')),{code:'22012'});
 assert.deepEqual(await chain(db),before);
 const auditor=await account(db,'AUDITOR');
 const [zip]=await both(()=>generateEvidence(db,provider,auditor,{}),()=>events.append(marker),()=>checkpoints.create('2026-01-01'));
 const content=await JSZip.loadAsync(zip.buffer);
 const manifest=JSON.parse(await content.file('manifest.json').async('string'));
 assert.equal(manifest.scope.eventCount,before.last_sequence);
 const next=fresh();
 const [,stale]=await pair(()=>keys.rotate(next,'test'),()=>events.append(marker));
 assert.equal(stale.error?.status,503);
 const service=new IntegrityEventService(db,{getMaterial:async()=>next});
 await service.append(marker);
 const stable=await chain(db);
 await keys.revoke(next.keyId,'test');
 await assert.rejects(service.append(marker),{code:'SIGNING_KEY_UNAVAILABLE'});
 assert.deepEqual(await chain(db),stable);
 await chain(db);
}
