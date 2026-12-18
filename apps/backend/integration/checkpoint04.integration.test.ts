import {createExcelReport,createPdfReport} from '../src/modules/reports/report-export.js';
import {generateEvidence} from '../src/modules/exports/package.js';
import {reportTypeSchema} from '@checador/contracts';

import process from 'node:process';
import console from 'node:console';
import {ReportService} from '../src/modules/reports/report-service.js';

import { generateKeyPairSync, randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import { authenticatedSessionSchema, csrfResponseSchema } from '@checador/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, vi, it } from 'vitest';

import { createApp } from '../src/app.js';
import type { Environment } from '../src/config/env.js';
import { createLogger } from '../src/logger.js';
import { EmployeeService } from '../src/modules/employees/employee-service.js';
import { materialFromPrivateKey } from '../src/modules/integrity/crypto.js';
import { IntegrityEventService } from '../src/modules/integrity/event-service.js';
import { SigningKeyService } from '../src/modules/integrity/key-service.js';
import { ScheduleService } from '../src/modules/schedules/schedule-service.js';
import { SettingsService } from '../src/modules/settings/settings-service.js';
import { ZoneService } from '../src/modules/zones/zone-service.js';
import { UserService } from '../src/modules/users/user-service.js';

const databaseUrl=process.env.TEST_CP04_DATABASE_URL;
const integrationDescribe=databaseUrl===undefined?describe.skip:describe.sequential;

integrationDescribe('Checkpoint 04 con PostgreSQL aislado',()=>{
  const migrationPool=new Pool({connectionString:databaseUrl});const runtimePool=new Pool({connectionString:databaseUrl,options:'-c role=checador_runtime'});const logger=createLogger('silent');
  const material=materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);const events=new IntegrityEventService(runtimePool,{getMaterial:()=>Promise.resolve(material)});
  const employees=new EmployeeService(runtimePool,events);const schedules=new ScheduleService(runtimePool,events);const zones=new ZoneService(runtimePool,events);const settings=new SettingsService(runtimePool,events);
  const suffix=randomUUID().slice(0,8);let actorId:string;let employeeId:string;let workDate:string;let checkOutAt:Date;
  const environment:Environment={NODE_ENV:'test',HOST:'127.0.0.1',PORT:3000,DATABASE_URL:databaseUrl??'postgresql://invalid',DATABASE_RUNTIME_ROLE:'checador_runtime',SIGNING_PRIVATE_KEY_PATH:'./invalid.pem',CHECKPOINT_SCHEDULER_ENABLED:false,CHECKPOINT_POLL_INTERVAL_MS:60_000,JOB_SCHEDULER_ENABLED:false,JOB_POLL_INTERVAL_MS:60_000,SESSION_SECRET:'phase4-integration-session-secret-at-least-32-characters',SESSION_TTL_MS:28_800_000,SESSION_COOKIE_NAME:'checador.phase4.sid',TRUST_PROXY_HOPS:0,LOGIN_MAX_ATTEMPTS:5,LOGIN_WINDOW_MINUTES:15,LOGIN_BLOCK_MINUTES:15,LOG_LEVEL:'silent'};
  const coords={latitude:19.432608,longitude:-99.133209};

  beforeAll(async()=>{const database=await migrationPool.query<{name:string}>('select current_database() name');if(!database.rows[0]?.name.endsWith('_test'))throw new Error('TEST_CP04_DATABASE_URL debe terminar en _test.');await migrate(drizzle(migrationPool),{migrationsFolder:'./drizzle'});const keyService=new SigningKeyService(migrationPool);const installation=await migrationPool.query('select 1 from installation limit 1');if(installation.rows[0])await keyService.rotate(material,`PHASE4_${suffix}`);else await keyService.initialize(material,'America/Mexico_City');
    actorId=randomUUID();await runtimePool.query(`insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,$3,'test-only',true,false)`,[actorId,`phase4_admin_${suffix}`,'Admin']);await runtimePool.query(`insert into user_roles(user_id,role)values($1,'ADMIN')`,[actorId]);
    employeeId=(await employees.create(actorId,{employeeNumber:`P4-${suffix}`,fullName:'Trabajadora Fase Cuatro'})).id;
    const days=[1,2,3,4,5,6,7].map(weekday=>weekday===7?{weekday,isWorkday:false as const,startTime:null,endTime:null,mealStartTime:null,mealEndTime:null}:{weekday,isWorkday:true as const,startTime:'09:00',endTime:'18:00',mealStartTime:'14:00',mealEndTime:'15:00'});const schedule=await schedules.create(actorId,{name:`Horario ${suffix}`,days});await schedules.assign(actorId,employeeId,schedule.scheduleId);const zone=await zones.create(actorId,{name:`Zona ${suffix}`,latitude:String(coords.latitude),longitude:String(coords.longitude),radiusMeters:'100'});await zones.assign(actorId,employeeId,zone.zoneId,'GRANT');const settingsHistory=await settings.history();if(settingsHistory.workforce.length===0)await settings.initialize(actorId);
    const today=Temporal.Now.instant().toZonedDateTimeISO('America/Mexico_City').toPlainDate();workDate=today.add({days:1}).toString();checkOutAt=new Date(today.add({days:1}).toPlainDateTime('18:05').toZonedDateTime('America/Mexico_City').toInstant().epochMilliseconds);
  });
  afterAll(async()=>{await runtimePool.end();await migrationPool.end();});

 it('valida jornada web, comidas, permisos, horas extra y exportaciones',async()=>{
  const users=new UserService(runtimePool);
  const temporary='Temp-'+randomUUID()+'-Aa1';
  const user=await users.create(actorId,{username:'admin13_'+suffix,displayName:'Admin',temporaryPassword:temporary,roles:['ADMIN']});
  const app=createApp({pool:runtimePool,environment,logger,integrityEvents:events});
  const agent=request.agent(app);
  let csrf=csrfResponseSchema.parse((await agent.get('/api/auth/csrf')).body).csrfToken;
  csrf=authenticatedSessionSchema.parse((await agent.post('/api/auth/login').set('x-csrf-token',csrf).send({username:user.username,password:temporary})).body).csrfToken;
  csrf=authenticatedSessionSchema.parse((await agent.post('/api/auth/change-password').set('x-csrf-token',csrf).send({currentPassword:temporary,newPassword:'Secure-'+randomUUID()+'-Aa1'})).body).csrfToken;
  await agent.put('/api/employees/'+employeeId+'/overtime/authorization').set('x-csrf-token',csrf).send({overtimeEnabled:true}).expect(200);
  await agent.post('/api/settings/overtime-rate').set('x-csrf-token',csrf).send({currency:'MXN',hourlyRate:'100.00'}).expect(201);
  await settings.setWorkforce(actorId,{weeklyOvertimeLimitMinutes:480,entryLateMinutes:10,exitEarlyMinutes:10,cutoffGraceMinutes:120});
 const start=+checkOutAt+(Temporal.PlainDate.from(workDate).dayOfWeek===4?4:3)*86400000;
 const date=Temporal.Instant.fromEpochMilliseconds(start).toZonedDateTimeISO('America/Mexico_City').toPlainDate();
 const q={employeeId,from:date.toString(),to:date.toString(),view:'EFFECTIVE' as const};
 const emp=await users.create(actorId,{username:'worker_'+suffix,displayName:'Worker',temporaryPassword:temporary,roles:['EMPLOYEE']});
 await employees.linkAccount(actorId,employeeId,emp.id);
 const browser=request.agent(app);
 vi.useFakeTimers({toFake:['Date']});
 try{
 vi.setSystemTime(start-535*60000);
 let token=csrfResponseSchema.parse((await browser.get('/api/auth/csrf')).body).csrfToken;
 token=authenticatedSessionSchema.parse((await browser.post('/api/auth/login').set('x-csrf-token',token).send({username:emp.username,password:temporary})).body).csrfToken;
 token=authenticatedSessionSchema.parse((await browser.post('/api/auth/change-password').set('x-csrf-token',token).send({currentPassword:temporary,newPassword:'Safe-'+randomUUID()+'-Aa1'})).body).csrfToken;
 for(const [t,type] of [[-535,'CHECK_IN'],[-425,'TEMPORARY_EXIT'],[-405,'TEMPORARY_RETURN'],[-230,'MEAL_START'],[-185,'MEAL_END'],[0,'OVERTIME_START'],[55,'TEMPORARY_EXIT'],[70,'TEMPORARY_RETURN'],[115,'CHECK_OUT']] as const){
 vi.setSystemTime(start+t*60000);
 const response=await browser.post('/api/attendance/me/movements').set('x-csrf-token',token).set('Idempotency-Key',randomUUID()).send({type,location:{...coords,accuracyMeters:5},...(type==='TEMPORARY_EXIT'?{reason:'prueba'}:{})});
 expect(response.status,type).toBe(201);
 }
 await browser.get('/api/attendance/history').query(q).expect(200);
 const service=new ReportService(runtimePool);
 const row=(await service.reportRows('OVERTIME_ESTIMATES',q)).rows[0];
 expect(row).toMatchObject({amount:'166.67',metrics:{ordinaryMinutes:450,overtimeMinutes:100,totalMinutes:550},meal:{grossMinutes:650,actualMinutes:45,deductibleMinutes:60}});
 expect((await service.statistics(q)).metrics).toMatchObject({ordinaryMinutes:450,overtimeMinutes:100,totalMinutes:550});
 for(const type of reportTypeSchema.options){
 const data=await service.reportRows(type,q);
 expect((await createExcelReport(type,q,data.rows,data.generatedAt)).length).toBeGreaterThan(500);
 expect((await createPdfReport(type,q,data.rows,data.generatedAt)).length).toBeGreaterThan(500);
 }
 for(let i=1;i<12;i++)await employees.create(actorId,{employeeNumber:'CP-'+i,fullName:'Ejemplo '+i});
 const annual={from:q.from,to:date.add({days:364}).toString(),view:q.view};
 const annualService=new ReportService(runtimePool,new Date(start+365*86400000));
 const timer=()=>process.hrtime.bigint();
 let time=timer();
 const log=(label:string,size:number)=>{console.log(label,size,Number(timer()-time)/1e6,process.memoryUsage().rss);time=timer()};
 log('statistics',(await annualService.statistics(annual)).series.length);
 const data=await annualService.reportRows('ATTENDANCE',annual);
 log('rows',data.rows.length);
 log('xlsx',(await createExcelReport('ATTENDANCE',annual,data.rows,data.generatedAt)).length);
 log('pdf',(await createPdfReport('ATTENDANCE',annual,data.rows,data.generatedAt)).length);
 }finally{vi.useRealTimers()}
 const auditor=await users.create(actorId,{username:'audit_'+suffix,displayName:'Audit',temporaryPassword:temporary,roles:['AUDITOR']});
 const zip=await generateEvidence(runtimePool,{getMaterial:()=>Promise.resolve(material)},auditor.id,{});
 expect(zip.buffer.length).toBeGreaterThan(500);
 },120000);
});