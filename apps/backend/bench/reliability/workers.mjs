import {setTimeout as wait} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {fixture,chain} from './common.mjs';
import {PushScheduler} from '../../dist/modules/push/scheduler.js';
import {FakePushProvider} from '../../dist/modules/push/provider.js';
import {AttendanceAutoCloseScheduler} from '../../dist/modules/jobs/attendance-auto-close-scheduler.js';
import {EmployeeReactivationScheduler} from '../../dist/modules/jobs/employee-reactivation-scheduler.js';
import {CheckpointScheduler} from '../../dist/modules/jobs/checkpoint-scheduler.js';
import {pino} from 'pino';

const logger=pino({enabled:false});
export async function run(ctx){
 const {db,events,employees,actor,checkpoints}=ctx;
 const {move,push,employeeId}=await fixture(ctx);
 const sender=new FakePushProvider();
 const worker=(s=sender)=>new PushScheduler(db,{PUSH_MAX_ATTEMPTS:2},logger,s);
 const status=async id=>(await db.query('select status,enabled from push_deliveries d join push_subscriptions s on d.subscription_id=s.id where s.id=$1',[id])).rows[0];
 for(const code of [404,410,429,503]){
  const id=await push();
  const fail=worker({send:async()=>{throw Object.assign(Error(),{statusCode:code,headers:{'retry-after':'35'}})}});
  await fail.runOnce();
  if(code===404||code===410)assert.deepEqual(await status(id),{status:'FAILED',enabled:false});
  else{
   assert.equal((await status(id)).status,'RETRY');
   const retry=await db.query("update jobs set run_at=now() where kind='PUSH_DELIVERY' and state='PENDING' and run_at>now()+interval '25 seconds'");
   assert.equal(retry.rowCount,1);
   await fail.runOnce();
   assert.equal((await status(id)).status,'FAILED');
  }
 }
 const stale=await push();
 const entered=Promise.withResolvers(),resume=Promise.withResolvers();
 const stuck=worker({send:async()=>{entered.resolve();await resume.promise;throw Error()}}).runOnce();
 await Promise.race([entered.promise,stuck.then(()=>assert.fail())]);
 assert.equal(await worker().runOnce(),false);
 await db.query("update jobs set lease_until=now()-interval '1 minute' where state='RUNNING'");
 await worker().runOnce();
 resume.resolve();
 await stuck;
 assert.equal((await status(stale)).status,'ACCEPTED');
 const cancelled=await push();
 await db.query('update push_subscriptions set enabled=false where id=$1',[cancelled]);
 await worker().runOnce();
 assert.equal((await status(cancelled)).status,'CANCELLED');
 assert.equal(sender.messages.length,1);

 // Pause the first claimant after claim, then let another instance recover the expired lease.
 async function reclaim(kind,make,method,service){
  const expired=()=>db.query("update jobs set lease_until=now()-interval '1 minute' where kind=$1 and state='RUNNING'",[kind]);
  const ready=Promise.withResolvers(),release=Promise.withResolvers();
  const old=make({[method]:async()=>{ready.resolve();await release.promise;throw Error('simulated failure')}}).runOnce();
  await Promise.race([ready.promise,old.then(()=>assert.fail(kind))]);
  assert.equal((await expired()).rowCount,1);
  assert.equal(await make(service).runOnce(),true);
  release.resolve();
  await old;
  assert.equal((await db.query("select id from jobs where kind=$1 and attempts=$2 and state='COMPLETED'",[kind,kind==='ATTENDANCE_AUTO_CLOSE'?3:2])).rowCount,1);
 }
 await move('2030-01-07','CHECK_IN','09:00');
 await db.query("update jobs set run_at=now() where kind='ATTENDANCE_AUTO_CLOSE'");
 // A changed cutoff releases the old lease. Its stale append must roll back.
 const before=await chain(db);
 const delayed={append:async(input,save)=>{
  await db.query("update jobs set state='PENDING',lease_until=null where kind='ATTENDANCE_AUTO_CLOSE'");
  return events.append(input,save);
 }};
 await new AttendanceAutoCloseScheduler(db,delayed,logger,60000).runOnce();
 assert.deepEqual(await chain(db),before);
 assert.equal((await db.query("select id from attendance_days where status='OPEN'")).rowCount,1);
 await reclaim('ATTENDANCE_AUTO_CLOSE',s=>new AttendanceAutoCloseScheduler(db,s,logger,60000),'append',events);
 assert.equal((await db.query('select * from attendance_movements')).rowCount,1);
 await employees.changeStatus(actor,employeeId,{status:'SUSPENDED',reason:'test',suspensionEndDate:'2030-01-08'});
 await db.query("update jobs set run_at=now() where kind='EMPLOYEE_REACTIVATION'");
 await reclaim('EMPLOYEE_REACTIVATION',s=>new EmployeeReactivationScheduler(db,s,logger,60000),'append',events);
 await db.query("insert into jobs(kind,logical_key,run_at,payload)values('DAILY_CHECKPOINT','test',now(),$1)",[{localDate:'2026-01-01'}]);
 await reclaim('DAILY_CHECKPOINT',s=>new CheckpointScheduler(db,s,logger,60000),'create',checkpoints);
 assert.equal((await db.query('select * from checkpoints')).rowCount,1);
 await chain(db);
 // Only the throwaway PostgreSQL cluster shares this network namespace.
 const {docker,id}=ctx;
 const server=docker('run','-d','--network','container:'+id,'-e','NODE_ENV=test',
  '-e','DATABASE_URL=postgresql://postgres:'+ctx.password+'@127.0.0.1:5432/checador',
  '-e','SESSION_SECRET='+randomBytes(32).toString('hex'),'-e','PUSH_ENABLED=false',
  '-e','CHECKPOINT_SCHEDULER_ENABLED=false','checador-15d:local');
 try{
  for(let i=0;;i++){
   await wait(300);
   if(docker('logs',server).includes('Backend iniciado'))break;
   assert(i<50,'Backend startup timeout');
  }
  docker('stop','--time','55',server);
  assert.equal(docker('inspect','--format','{{.State.ExitCode}}',server),'0');
  assert.match(docker('logs',server),/Backend detenido/);
 }finally{docker('rm','-f',server)}
}
