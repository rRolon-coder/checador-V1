import {URL} from 'node:url';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import process from 'node:process';
import console from 'node:console';
import {performance} from 'node:perf_hooks';
import {reportTypeSchema} from '@checador/contracts';
import {materialFromPrivateKey} from '../dist/modules/integrity/crypto.js';
import {SigningKeyService} from '../dist/modules/integrity/key-service.js';
import {IntegrityEventService} from '../dist/modules/integrity/event-service.js';
import {EmployeeService} from '../dist/modules/employees/employee-service.js';
import {ScheduleService} from '../dist/modules/schedules/schedule-service.js';
import {SettingsService} from '../dist/modules/settings/settings-service.js';
import {ZoneService} from '../dist/modules/zones/zone-service.js';
import {AttendanceService} from '../dist/modules/attendance/attendance-service.js';
import {CorrectionService} from '../dist/modules/corrections/correction-service.js';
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
 const actor=randomUUID();
 await db.query("insert into users(id,username,display_name,password_hash,enabled,must_change_password) values($1,'fixture','Fixture','unused',true,false)",[actor]);
 await db.query("insert into user_roles(user_id,role)values($1,'ADMIN')",[actor]);
 const employees=new EmployeeService(db,events), schedules=new ScheduleService(db,events);
 const zones=new ZoneService(db,events), settings=new SettingsService(db,events);
 await settings.initialize(actor);
 const coords={latitude:19.43,longitude:-99.13};
 const zone=await zones.create(actor,{name:'Centro',latitude:'19.43',longitude:'-99.13',radiusMeters:'100'});
 const schedule=await schedules.create(actor,{name:'Laboral',days:[1,2,3,4,5,6,7].map(weekday=>weekday===7?{weekday,isWorkday:false,startTime:null,endTime:null,mealStartTime:null,mealEndTime:null}:{weekday,isWorkday:true,startTime:'09:00',endTime:'18:00',mealStartTime:'14:00',mealEndTime:'15:00'})});
 for(let i=0;i<size;i++){
  const {id:employeeId}=await employees.create(actor,{employeeNumber:'T'+String(i).padStart(3,'0'),fullName:'Persona '+i});
  await schedules.assign(actor,employeeId,schedule.scheduleId);
  await zones.assign(actor,employeeId,zone.zoneId,'GRANT');
  for(let d=0;d<days;d++){
   if(d%7===6||(d+i)%29===0)continue;
   const send=(type,h)=>{const effectiveAt=new Date(date(d)+'T'+h+':00-06:00');return attendance.registerMovement({employeeId,type,...coords,effectiveAt,receivedAt:effectiveAt,...type==='TEMPORARY_EXIT'?{reason:'Prueba'}:{}})};
   await send('CHECK_IN',(d+i)%4?'09:00':'09:25');
   if((d+i)%8===0){await send('TEMPORARY_EXIT','11:00');await send('TEMPORARY_RETURN','11:20')}
   if((d+i)%13){await send('MEAL_START','14:10');await send('MEAL_END','15:00')}
   const exit=await send('CHECK_OUT','18:00');
   if((d+i)%31===0)await corrections.intervene(actor,'CORRECT',{employeeId,workDate:date(d),movementId:exit.id,expectedRevision:0,changes:{effectiveAt:new Date(date(d)+'T17:30:00-06:00').toISOString()},reason:'Prueba'});
  }
  console.log('seed',i+1);
 }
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
