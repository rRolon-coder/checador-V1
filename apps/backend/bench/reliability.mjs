import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {execFileSync} from 'node:child_process';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {SigningKeyService} from '../dist/modules/integrity/key-service.js';
import {materialFromPrivateKey} from '../dist/modules/integrity/crypto.js';
import {IntegrityEventService} from '../dist/modules/integrity/event-service.js';
import {CheckpointService} from '../dist/modules/integrity/checkpoint-service.js';
import {seedWorkforce} from './workforce.mjs';

const mode=process.argv[2];
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const folder=resolve(import.meta.dirname,'../drizzle');
const suites=['recovery','migrations','concurrency','workers'];
assert(mode==='reliability'||suites.includes(mode));
for(const name of suites){
 if(mode!=='reliability'&&mode!==name)continue;
 console.log('15D',name);
 if(['workers','recovery'].includes(name))execFileSync('docker',['build','--target','production','-t','checador-15d:local','.'],{stdio:'inherit'});
 const dir=mkdtempSync(join(tmpdir(),'rel15-'));
 const password=randomUUID();
 const id=docker('run','--rm','-d','-p','127.0.0.1::5432','-e','POSTGRES_PASSWORD='+password,
  '-e','POSTGRES_DB=checador','postgres:18-alpine','postgres','-c','fsync=off');
 assert.match(id,/^[a-f0-9]{64}$/);
 const pools=[];
 try{
  for(let n=0;;n++){
   await wait(500);
   try{docker('exec',id,'pg_isready','-h','127.0.0.1','-U','postgres');break}catch{assert(n<120)}
  }
  const port=Number(docker('port',id,'5432/tcp').split(':').at(-1));
  assert(port>0);
  function connect(database='checador',runtime=false){
   const db=new Pool({user:'postgres',host:'127.0.0.1',password,port,database,
    options:runtime?'-c role=checador_runtime':'',statement_timeout:30000});
   pools.push(db);
   return db;
  }
  const owner=connect(),db=connect('checador',true);
  const keys=new SigningKeyService(owner);
  const fresh=()=>materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);
  const key=fresh(),provider={getMaterial:async()=>key};
  const events=new IntegrityEventService(db,provider);
  const checkpoints=new CheckpointService(db,provider);
  const context={password,db,owner,connect,keys,key,provider,fresh,events,checkpoints,dir,id,docker,folder};
  const {run}=await import('./reliability/'+name+'.mjs');
  if(name==='migrations')await run(context);
  else{
   await migrate(drizzle(owner),{migrationsFolder:folder});
   await keys.initialize(key,'America/Mexico_City');
   assert.equal((await db.query('select current_user')).rows[0].current_user,'checador_runtime');
   const full=name==='recovery';
   await seedWorkforce(db,events,full&&process.argv[3]!=="smoke"?90:0,full?12:2,extra=>run({...context,...extra}));
  }
  console.log('PASS',name);
 }finally{
  await Promise.all(pools.map(pool=>pool.end()));
  docker('stop','-t','2',id);
  rmSync(dir,{recursive:true,force:true});
 }
}
