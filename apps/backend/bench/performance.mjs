import {CorrectionService} from '../dist/modules/corrections/correction-service.js';
import {seedWorkforce} from './workforce.mjs';
import {URL} from 'node:url';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import process from 'node:process';
import console from 'node:console';
import {performance} from 'node:perf_hooks';
import {reportTypeSchema} from '@checador/contracts';
import {materialFromPrivateKey} from '../dist/modules/integrity/crypto.js';
import {SigningKeyService} from '../dist/modules/integrity/key-service.js';
import {IntegrityEventService} from '../dist/modules/integrity/event-service.js';
import {AttendanceService} from '../dist/modules/attendance/attendance-service.js';
import {ReportService} from '../dist/modules/reports/report-service.js';
import {createExcelReport,createPdfReport} from '../dist/modules/reports/report-export.js';

const url=new URL(process.env.PERF_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.pathname!=='/perf15_test')throw Error('Base de prueba local requerida');
const connectionString=url.href;
const owner=new Pool({connectionString});
const db=new Pool({connectionString,options:'-c role=checador_runtime'});
const key=materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);
const events=new IntegrityEventService(db,{getMaterial:async()=>key});
const attendance=new AttendanceService(db,events), corrections=new CorrectionService(db,events);
const days=Number(process.env.DAYS??365),size=Number(process.env.WORKERS??12);
const date=(d)=>new Date(Date.UTC(2030,0,7+d)).toISOString().slice(0,10);
const q={from:date(0),to:date(days-1),view:'EFFECTIVE'};
const now=new Date(date(days)+'T12:00Z');
const service=new ReportService(db,now);
async function seed(){
 if((await owner.query("select to_regclass('installation') t")).rows[0].t)throw Error('Se requiere base vacía');
 await migrate(drizzle(owner),{migrationsFolder:'./drizzle'});
 await new SigningKeyService(owner).initialize(key,'America/Mexico_City');
 await seedWorkforce(db,events,days,size);
 await owner.query('analyze');
}
try{if(process.argv[2]==='seed')await seed();else if(process.argv[2]==='load')await load();else await measure()}finally{await db.end();await owner.end()}
async function measure(){
 const id=(await db.query('select id from employees order by employee_number limit 1')).rows[0].id;
 const results={};
 let queries=0,sql=0;

 const {Client}=await import('pg');
 const original=Client.prototype.query;
 Client.prototype.query=function(...args){
  const start=performance.now();
  queries++;
  const cb=args.at(-1);
  if(typeof cb==='function')args[args.length-1]=(...values)=>{sql+=performance.now()-start;return cb(...values)};
  const result=original.apply(this,args);
  if(result?.then)return result.finally(()=>{sql+=performance.now()-start});
  return result;
 };
 const run=async(label,fn,n=5)=>{
  const times=[];
  let value;
  for(let i=0;i<=n;i++){
   queries=0;sql=0;const t=performance.now();
   value=await fn();
   if(i)times.push(Math.round(performance.now()-t));
  }
  times.sort((a,b)=>a-b);
  const t=performance.now();
  const bytes=value instanceof Uint8Array?value:JSON.stringify(value,(k,v)=>k==='generatedAt'?undefined:v);
  if(typeof bytes==='string')results[label]=createHash('sha256').update(bytes).digest('hex');
  console.log(label,'queries',queries,'sql',Math.round(sql),'ms',times.join('/'),bytes.length,Math.round(performance.now()-t),Math.round(process.memoryUsage().rss/1048576),Math.round(process.memoryUsage().heapUsed/1048576));
  return value;
 };
 await run('operational',()=>service.operational(q.to));
 await run('personal',()=>attendance.personalState(id,now));
 await run('history',()=>corrections.list({...q,employeeId:id,page:1,pageSize:20}));
 await run('month',()=>service.statistics({...q,to:date(29)}));
 await run('annual',()=>service.statistics(q));
 const rows=await run('rows',async()=>(await service.reportRows('ATTENDANCE',q)).rows);
 await run('weekly',async()=>(await service.reportRows('WEEKLY_SUMMARY',q)).rows);
 await run('economic',async()=>(await service.reportRows('OVERTIME_ESTIMATES',q)).rows);
 await run('xlsx',()=>createExcelReport('ATTENDANCE',q,rows,now.toISOString()));
 await run('pdf',()=>createPdfReport('ATTENDANCE',q,rows,now.toISOString()));
 for(const type of reportTypeSchema.options)for(const view of ['ORIGINAL','EFFECTIVE']){
 const data=await service.reportRows(type,{...q,view,to:date(29)});
 results[type+view]=createHash('sha256').update(JSON.stringify(data.rows)).digest('hex');
 }
 const file=process.env.PERF_REFERENCE;
 if(process.argv[2]==='before')writeFileSync(file,JSON.stringify(results),{flag:'wx'});
 else if(readFileSync(file,'utf8')!==JSON.stringify(results))throw Error('Resultados diferentes');
 console.log('OK',Object.keys(results).length);
}

async function load(){
 const ids=(await db.query('select id from employees order by employee_number limit 12')).rows;
 const rows=(await service.reportRows('ATTENDANCE',q)).rows;
 const times=[];
 const reads=async({id})=>{
  for(let i=0;i<10;i++){
   const t=performance.now();
   await attendance.personalState(id,now);
   times.push(performance.now()-t);
  }
 };
 await Promise.all([...ids.map(reads),service.statistics(q),createExcelReport('ATTENDANCE',q,rows,now.toISOString()),createPdfReport('ATTENDANCE',q,rows,now.toISOString())]);
 times.sort((a,b)=>a-b);
 console.log('personal',times.length,'p95',times[Math.ceil(times.length*.95)-1],'max',times.at(-1));
}
