import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {writeFileSync,readFileSync,mkdirSync,utimesSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import process from 'node:process';
import {generateVAPIDKeys} from 'web-push';
import {CorrectionService} from '../../dist/modules/corrections/correction-service.js';
import {account,fixture,chain,marker} from './common.mjs';

export async function run(ctx){
 const {db,id,dir,docker,keys,fresh,events,actor,checkpoints}=ctx;
 const {move,push,overtime,employeeId}=await fixture(ctx);
 const auditor=await account(db,'AUDITOR');
 await overtime();
 await move('2030-04-08','CHECK_IN','09:25');
 await move('2030-04-08','OVERTIME_START','18:00');
 await move('2030-04-08','CHECK_OUT','18:35');
 const corrections=new CorrectionService(db,events);
 const base={employeeId,workDate:'2030-04-08',reason:'test',scope:'DAY'};
 const first=(await db.query("select m.id from attendance_movements m join attendance_days d on d.id=m.attendance_day_id where employee_id=$1 and work_date=$2 and movement_type='CHECK_IN'",[employeeId,base.workDate])).rows[0];
 const partial=await corrections.intervene(actor,'JUSTIFY',{...base,expectedRevision:0,incidents:[{type:'LATE_ENTRY',movementId:first.id}]});
 await corrections.intervene(actor,'JUSTIFY',{...base,expectedRevision:1});
 await corrections.intervene(actor,'REVOKE_JUSTIFICATION',{employeeId,workDate:base.workDate,reason:'test',expectedRevision:2,justificationId:partial.interventions[0].id});
 await move('2030-04-09','CHECK_IN','09:00');
 await push();
 await checkpoints.create('2026-01-01');
 const key=fresh();
 await keys.rotate(key,'fixture');
 await assert.rejects(events.append(marker));
 const head=await chain(db);
 const archive=join(dir,'backup'),secret=join(dir,'secret'),pem=join(dir,'pem'),env=join(dir,'env'),vapid=join(dir,'push'),out=join(dir,'out');
 mkdirSync(archive);
 const write=(p,s)=>writeFileSync(p,s,{mode:0o600});
 write(secret,randomBytes(32).toString('hex'));
 write(pem,key.privateKey.export({format:'pem',type:'pkcs8'}));
 write(env,'NODE_ENV=test');
 write(vapid,generateVAPIDKeys().privateKey);
 function command(ok,...args){
  const r=spawnSync(process.execPath,['infrastructure/production/recovery.mjs',...args],{encoding:'utf8'});
  const logs=r.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.equal(r.status,ok?0:1,r.stdout);
  return logs[0];
 }
 const save=(...args)=>join(archive,command(true,...args).name);
 const identity=save('identity',env,pem,archive,secret,vapid);
 command(true,'recover-identity',identity,secret,out);
 command(false,'recover-identity',identity,secret,out);
 for(const [file,original] of [['production.env',env],['signing.pem',pem],['vapid.key',vapid]])
  assert(readFileSync(join(out,file)).equals(readFileSync(original)));
 const backup=()=>save('backup',id,archive,secret,'1');
 const expired=backup();
 utimesSync(expired,new Date(0),new Date(0));
 const file=backup();
 assert(!existsSync(expired));
 command(false,'restore',identity,secret);
 const wrong=join(dir,'wrong');
 write(wrong,randomBytes(32).toString('hex'));
 command(false,'restore',file,wrong);
 const bad=join(dir,'checador-db-bad.gcm');
 write(bad,readFileSync(file).subarray(0,-1));
 write(bad+'.sha256','invalid');
 command(false,'restore',bad,secret);
 write(bad+'.sha256',createHash('sha256').update(readFileSync(bad)).digest('hex'));
 command(false,'restore',bad,secret);
 const restored=command(true,'restore',file,secret).container;
 assert.match(restored,/^checador-restore-[a-f0-9-]{36}$/);
 try{
  const sql=(container,q)=>docker('exec',container,'psql','-XAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','checador','-c',q);
  const tables=sql(id,"select tablename from pg_tables where schemaname in ('public','drizzle') order by 1").split(/\r?\n/);
  const snapshot=tables.map(t=>{
   assert.match(t,/^[a-z_]+$/);
   return "select '"+t+"',count(*),encode(sha256(convert_to(string_agg(x,'|' order by x),'UTF8')),'hex') from (select to_jsonb(r)::text x from "+(t==='__drizzle_migrations'?'drizzle.':'')+t+" r) rows";
  }).join(' union all ')+' order by 1';
  assert.equal(sql(restored,snapshot),sql(id,snapshot));
  const test=readFileSync(join(import.meta.dirname,'resume.mjs'),'utf8');
  const r=spawnSync('docker',['run','--rm','-i','--network','container:'+restored,'checador-15d:local','node','--input-type=module','-e',test,head.last_hash,head.last_sequence,auditor],{input:readFileSync(join(out,'signing.pem')),encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  assert.equal(sql(id,'select last_hash from chain_head'),head.last_hash);
  assert.notEqual(sql(restored,'select last_hash from chain_head'),head.last_hash);
 }finally{docker('rm','-fv',restored)}
}
