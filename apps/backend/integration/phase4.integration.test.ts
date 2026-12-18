import {ReportService} from '../src/modules/reports/report-service.js';
import {periods,balance} from '../src/modules/overtime/service.js';
import {generateVAPIDKeys} from 'web-push';
import {randomBytes} from 'node:crypto';
import {PushScheduler} from '../src/modules/push/scheduler.js';
import {FakePushProvider} from '../src/modules/push/provider.js';
import {pushDeviceSchema} from '@checador/contracts';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import { attendanceDayListResponseSchema, authenticatedSessionSchema, csrfResponseSchema } from '@checador/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, vi, it } from 'vitest';

import { createApp } from '../src/app.js';
import type { Environment } from '../src/config/env.js';
import { createLogger } from '../src/logger.js';
import { AttendanceService } from '../src/modules/attendance/attendance-service.js';
import { EmployeeService } from '../src/modules/employees/employee-service.js';
import { materialFromPrivateKey } from '../src/modules/integrity/crypto.js';
import { IntegrityEventService } from '../src/modules/integrity/event-service.js';
import { SigningKeyService } from '../src/modules/integrity/key-service.js';
import { AttendanceAutoCloseScheduler } from '../src/modules/jobs/attendance-auto-close-scheduler.js';
import { ScheduleService } from '../src/modules/schedules/schedule-service.js';
import { SettingsService } from '../src/modules/settings/settings-service.js';
import { ZoneService } from '../src/modules/zones/zone-service.js';
import { UserService } from '../src/modules/users/user-service.js';

const databaseUrl=process.env.TEST_PHASE4_DATABASE_URL;
const integrationDescribe=databaseUrl===undefined?describe.skip:describe.sequential;

integrationDescribe('fase 4 con PostgreSQL real',()=>{
  const migrationPool=new Pool({connectionString:databaseUrl});const runtimePool=new Pool({connectionString:databaseUrl,options:'-c role=checador_runtime'});const logger=createLogger('silent');
  const material=materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);const events=new IntegrityEventService(runtimePool,{getMaterial:()=>Promise.resolve(material)});
  const employees=new EmployeeService(runtimePool,events);const schedules=new ScheduleService(runtimePool,events);const zones=new ZoneService(runtimePool,events);const settings=new SettingsService(runtimePool,events);const attendance=new AttendanceService(runtimePool,events);
  const suffix=randomUUID().slice(0,8);let actorId:string;let employeeId:string;let workDate:string;let checkInAt:Date;let checkOutAt:Date;
  const environment:Environment={NODE_ENV:'test',HOST:'127.0.0.1',PORT:3000,DATABASE_URL:databaseUrl??'postgresql://invalid',DATABASE_RUNTIME_ROLE:'checador_runtime',SIGNING_PRIVATE_KEY_PATH:'./invalid.pem',CHECKPOINT_SCHEDULER_ENABLED:false,CHECKPOINT_POLL_INTERVAL_MS:60_000,JOB_SCHEDULER_ENABLED:false,JOB_POLL_INTERVAL_MS:60_000,SESSION_SECRET:'phase4-integration-session-secret-at-least-32-characters',SESSION_TTL_MS:28_800_000,SESSION_COOKIE_NAME:'checador.phase4.sid',TRUST_PROXY_HOPS:0,LOGIN_MAX_ATTEMPTS:5,LOGIN_WINDOW_MINUTES:15,LOGIN_BLOCK_MINUTES:15,LOG_LEVEL:'silent'};
  const coords={latitude:19.432608,longitude:-99.133209};

  beforeAll(async()=>{const database=await migrationPool.query<{name:string}>('select current_database() name');if(!database.rows[0]?.name.endsWith('_test'))throw new Error('TEST_PHASE4_DATABASE_URL debe terminar en _test.');await migrate(drizzle(migrationPool),{migrationsFolder:'./drizzle'});const keyService=new SigningKeyService(migrationPool);const installation=await migrationPool.query('select 1 from installation limit 1');if(installation.rows[0])await keyService.rotate(material,`PHASE4_${suffix}`);else await keyService.initialize(material,'America/Mexico_City');
    actorId=randomUUID();await runtimePool.query(`insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,$3,'test-only',true,false)`,[actorId,`phase4_admin_${suffix}`,'Admin']);await runtimePool.query(`insert into user_roles(user_id,role)values($1,'ADMIN')`,[actorId]);
    employeeId=(await employees.create(actorId,{employeeNumber:`P4-${suffix}`,fullName:'Trabajadora Fase Cuatro'})).id;
    const days=[1,2,3,4,5,6,7].map(weekday=>({weekday,isWorkday:true as const,startTime:'09:00',endTime:'18:00',mealStartTime:'12:00',mealEndTime:'14:30'}));const schedule=await schedules.create(actorId,{name:`Horario ${suffix}`,days});await schedules.assign(actorId,employeeId,schedule.scheduleId);const zone=await zones.create(actorId,{name:`Zona ${suffix}`,latitude:String(coords.latitude),longitude:String(coords.longitude),radiusMeters:'100'});await zones.assign(actorId,employeeId,zone.zoneId,'GRANT');const settingsHistory=await settings.history();if(settingsHistory.workforce.length===0)await settings.initialize(actorId);
    const today=Temporal.Now.instant().toZonedDateTimeISO('America/Mexico_City').toPlainDate();workDate=today.add({days:1}).toString();checkInAt=new Date(today.add({days:1}).toPlainDateTime('09:05').toZonedDateTime('America/Mexico_City').toInstant().epochMilliseconds);checkOutAt=new Date(today.add({days:1}).toPlainDateTime('18:05').toZonedDateTime('America/Mexico_City').toInstant().epochMilliseconds);
  });
  afterAll(async()=>{await runtimePool.end();await migrationPool.end();});

  it('registra jornada completa, clasifica y encadena evidencia atómicamente',async()=>{const entry=await attendance.registerMovement({employeeId,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords,idempotencyKey:`entry-${suffix}`});expect(entry.classification).toBe('ON_TIME');const exit=await attendance.registerMovement({employeeId,type:'CHECK_OUT',effectiveAt:checkOutAt,receivedAt:checkOutAt,...coords,idempotencyKey:`exit-${suffix}`});expect(exit.classification).toBe('AFTER_SCHEDULE');const day=(await attendance.list({page:1,pageSize:20,employeeId,from:workDate,to:workDate})).items[0]!;expect(day.status).toBe('COMPLETED');expect((await attendance.getDay(day.id)).movements).toHaveLength(2);const evidence=await runtimePool.query<{count:number}>(`select count(*)::int count from integrity_events where employee_id=$1 and event_type like 'ATTENDANCE_%'`,[employeeId]);expect(evidence.rows[0]?.count).toBe(2);});

  it('permite salida temporal, regreso y salida directa desde permiso',async()=>{const second=(await employees.create(actorId,{employeeNumber:`P4-B-${suffix}`,fullName:'Segunda'})).id;const schedule=(await runtimePool.query<{schedule_id:string}>('select schedule_id from schedule_versions order by recorded_at limit 1')).rows[0]!.schedule_id;await schedules.assign(actorId,second,schedule);const zone=(await runtimePool.query<{zone_id:string}>('select zone_id from zone_versions order by recorded_at limit 1')).rows[0]!.zone_id;await zones.assign(actorId,second,zone,'GRANT');await attendance.registerMovement({employeeId:second,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords});const temporary=new Date(checkInAt.getTime()+60_000);await attendance.registerMovement({employeeId:second,type:'TEMPORARY_EXIT',effectiveAt:temporary,receivedAt:temporary,...coords,reason:'Diligencia'});const returned=new Date(temporary.getTime()+60_000);await attendance.registerMovement({employeeId:second,type:'TEMPORARY_RETURN',effectiveAt:returned,receivedAt:returned,...coords});const temporaryAgain=new Date(returned.getTime()+60_000);await attendance.registerMovement({employeeId:second,type:'TEMPORARY_EXIT',effectiveAt:temporaryAgain,receivedAt:temporaryAgain,...coords,reason:'Otra diligencia'});await attendance.registerMovement({employeeId:second,type:'CHECK_OUT',effectiveAt:new Date(temporaryAgain.getTime()+60_000),receivedAt:new Date(temporaryAgain.getTime()+60_000),...coords});expect((await attendance.state(second,checkInAt)).dayStatus).toBe('COMPLETED');});

  it('rechaza transiciones, geocercas y nuevas entradas por estado laboral',async()=>{await expect(attendance.registerMovement({employeeId,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords})).rejects.toMatchObject({code:'ATTENDANCE_DAY_ALREADY_EXISTS'});const inactive=(await employees.create(actorId,{employeeNumber:`P4-I-${suffix}`,fullName:'Inactiva'})).id;await employees.changeStatus(actorId,inactive,{status:'INACTIVE',reason:'Baja'});await expect(attendance.registerMovement({employeeId:inactive,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords})).rejects.toMatchObject({code:'EMPLOYEE_NOT_ACTIVE'});const third=(await employees.create(actorId,{employeeNumber:`P4-G-${suffix}`,fullName:'Fuera zona'})).id;const schedule=(await runtimePool.query<{schedule_id:string}>('select schedule_id from schedule_versions order by recorded_at limit 1')).rows[0]!.schedule_id;await schedules.assign(actorId,third,schedule);const zone=(await runtimePool.query<{zone_id:string}>('select zone_id from zone_versions order by recorded_at limit 1')).rows[0]!.zone_id;await zones.assign(actorId,third,zone,'GRANT');await expect(attendance.registerMovement({employeeId:third,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,latitude:0,longitude:0})).rejects.toMatchObject({code:'OUTSIDE_AUTHORIZED_ZONE'});});

  it('revierte la asistencia cuando falla la firma y protege movimientos históricos',async()=>{const atomic=(await employees.create(actorId,{employeeNumber:`P4-T-${suffix}`,fullName:'Atómica'})).id;const schedule=(await runtimePool.query<{schedule_id:string}>('select schedule_id from schedule_versions order by recorded_at limit 1')).rows[0]!.schedule_id;await schedules.assign(actorId,atomic,schedule);const zone=(await runtimePool.query<{zone_id:string}>('select zone_id from zone_versions order by recorded_at limit 1')).rows[0]!.zone_id;await zones.assign(actorId,atomic,zone,'GRANT');const broken=new AttendanceService(runtimePool,new IntegrityEventService(runtimePool,{getMaterial:()=>Promise.reject(new Error('SIGNING_UNAVAILABLE'))}));await expect(broken.registerMovement({employeeId:atomic,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords})).rejects.toThrow('SIGNING_UNAVAILABLE');expect((await attendance.list({page:1,pageSize:20,employeeId:atomic})).total).toBe(0);const historical=(await runtimePool.query<{id:string}>('select id from attendance_movements limit 1')).rows[0]!;await expect(runtimePool.query(`update attendance_movements set reason='alterado' where id=$1`,[historical.id])).rejects.toBeDefined();});

  it('hace idempotente la concurrencia y no bifurca la jornada',async()=>{const concurrent=(await employees.create(actorId,{employeeNumber:`P4-C-${suffix}`,fullName:'Concurrente'})).id;const schedule=(await runtimePool.query<{schedule_id:string}>('select schedule_id from schedule_versions order by recorded_at limit 1')).rows[0]!.schedule_id;await schedules.assign(actorId,concurrent,schedule);const zone=(await runtimePool.query<{zone_id:string}>('select zone_id from zone_versions order by recorded_at limit 1')).rows[0]!.zone_id;await zones.assign(actorId,concurrent,zone,'GRANT');const input={employeeId:concurrent,type:'CHECK_IN' as const,effectiveAt:checkInAt,receivedAt:checkInAt,...coords,idempotencyKey:`concurrent-${suffix}`};const results=await Promise.all([attendance.registerMovement(input),attendance.registerMovement(input)]);expect(results[0].id).toBe(results[1].id);const count=await runtimePool.query<{count:string}>('select count(*)::text count from attendance_days where employee_id=$1',[concurrent]);expect(Number(count.rows[0]?.count)).toBe(1);});

  it('cierra automáticamente sin fabricar movimientos y protege las consultas',async()=>{const open=(await employees.create(actorId,{employeeNumber:`P4-A-${suffix}`,fullName:'Autocierre'})).id;const schedule=(await runtimePool.query<{schedule_id:string}>('select schedule_id from schedule_versions order by recorded_at limit 1')).rows[0]!.schedule_id;await schedules.assign(actorId,open,schedule);const zone=(await runtimePool.query<{zone_id:string}>('select zone_id from zone_versions order by recorded_at limit 1')).rows[0]!.zone_id;await zones.assign(actorId,open,zone,'GRANT');await attendance.registerMovement({employeeId:open,type:'CHECK_IN',effectiveAt:checkInAt,receivedAt:checkInAt,...coords});const day=(await attendance.list({page:1,pageSize:20,employeeId:open})).items[0]!;await runtimePool.query(`update jobs set run_at=now() where logical_key=$1`,[`attendance-auto-close:${day.id}`]);expect(await new AttendanceAutoCloseScheduler(runtimePool,events,logger,60_000).runOnce()).toBe(true);const closed=await attendance.getDay(day.id);expect(closed.status).toBe('INCOMPLETE');expect(closed.movements).toHaveLength(1);const evidence=await runtimePool.query<{count:number}>(`select count(*)::int count from integrity_events where event_type='SESSION_AUTO_CLOSED' and employee_id=$1`,[open]);expect(evidence.rows[0]?.count).toBe(1);const app=createApp({pool:runtimePool,environment:{...environment,PUSH_ENABLED:true},logger,integrityEvents:events});await request(app).get('/api/attendance/days').expect(401);});

  it('restringe las consultas EMPLOYEE a sus propias jornadas',async()=>{const users=new UserService(runtimePool);const temporary=`Temporal-${randomUUID()}-Aa1`;const definitive=`Definitiva-${randomUUID()}-Aa1`;const user=await users.create(actorId,{username:`phase4_employee_${suffix}`,displayName:'Empleado fase 4',temporaryPassword:temporary,roles:['EMPLOYEE']});await employees.linkAccount(actorId,employeeId,user.id);const app=createApp({pool:runtimePool,environment:{...environment,PUSH_ENABLED:true},logger,integrityEvents:events});vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(checkInAt.getTime()+86400000));const agent=request.agent(app);try{let csrf=csrfResponseSchema.parse((await agent.get('/api/auth/csrf')).body).csrfToken;csrf=authenticatedSessionSchema.parse((await agent.post('/api/auth/login').set('x-csrf-token',csrf).send({username:user.username,password:temporary})).body).csrfToken;csrf=authenticatedSessionSchema.parse((await agent.post('/api/auth/change-password').set('x-csrf-token',csrf).send({currentPassword:temporary,newPassword:definitive})).body).csrfToken;
    const base='/api/push/subscriptions';
    const sub={endpoint:'https://fcm.googleapis.com/fcm/send/example',expirationTime:null,keys:{auth:randomBytes(16).toString('base64url'),p256dh:generateVAPIDKeys().publicKey}};
    await agent.post(base).send(sub).expect(403);
    const add=()=>agent.post(base).set('x-csrf-token',csrf).send(sub).expect(201);
    const device=pushDeviceSchema.parse((await add()).body);
    expect(pushDeviceSchema.parse((await add()).body).id).toBe(device.id);
    const sender=new FakePushProvider();
    const worker=new PushScheduler(runtimePool,environment,logger,sender);
    const testPath=base+'/'+device.id+'/test';
    await agent.post(testPath).set('x-csrf-token',csrf).expect(202);
    await agent.post(testPath).set('x-csrf-token',csrf).expect(429);
    const failed=new PushScheduler(runtimePool,environment,logger,{send:()=>Promise.reject(Object.assign(new Error('offline'),{statusCode:503}))});
    await failed.runOnce();
    expect((await runtimePool.query("select id from push_deliveries where status='RETRY'")).rowCount).toBe(1);
    await runtimePool.query("update jobs set run_at=now() where kind='PUSH_DELIVERY'");
    await worker.runOnce();
    expect(sender.messages.pop()?.type).toBe('TEST');
    const dispatch=async(type:string)=>{
      await runtimePool.query("update jobs set run_at=now() where kind='PUSH_REMINDER' and payload->>'type'=$1",[type]);
      await worker.runOnce();
      await Promise.all([worker.runOnce(),worker.runOnce()]);
      expect(sender.messages.at(-1)?.type).toBe(type);
    };
    const path='/api/attendance/me/movements';
    await agent.post(path).send({}).expect(403);
    await agent.get('/api/attendance/me/state').expect(200);

      const key=randomUUID();
      const send=(type:string,k=randomUUID() as string)=>agent.post(path).set('x-csrf-token',csrf).set('Idempotency-Key',k).send({type,location:{...coords,accuracyMeters:5},...(type==='TEMPORARY_EXIT'?{reason:'prueba'}:{})});
      await agent.post(path).set('x-csrf-token',csrf).set('Idempotency-Key',randomUUID()).send({type:'CHECK_IN',employeeId,location:{...coords,accuracyMeters:5}}).expect(400);
      await agent.post(path).set('x-csrf-token',csrf).set('Idempotency-Key',randomUUID()).send({type:'CHECK_IN',location:{latitude:0,longitude:0,accuracyMeters:5}}).expect(409);
      await send('CHECK_IN',key).expect(201);
      await send('CHECK_IN',key).expect(200);
      await send('CHECK_OUT',key).expect(409);
      await send('MEAL_START').expect(409);
      vi.setSystemTime(Date.now()+175*60000);
      await dispatch('MEAL_START_REMINDER');
      await send('MEAL_START').expect(201);
      await send('TEMPORARY_EXIT').expect(409);
      vi.setSystemTime(Date.now()+145*60000);
      await dispatch('MEAL_RETURN_REMINDER');
      await send('MEAL_END').expect(201);
      await send('MEAL_START').expect(409);
      for(const type of ['TEMPORARY_EXIT','TEMPORARY_RETURN','CHECK_OUT']){
        vi.setSystemTime(Date.now()+60000);
        if(type==='CHECK_OUT'){
          vi.setSystemTime(new Date(checkInAt.getTime()+86400000+525*60000));
          await dispatch('CHECK_OUT_REMINDER');
          expect(sender.messages).toHaveLength(3);
        }
        await send(type).expect(201);
      }
      const signed=await runtimePool.query("select event_id from integrity_events where actor_user_id=$1 and source='EMPLOYEE'",[user.id]);
      expect(signed.rows).toHaveLength(6);
    const own=await agent.get('/api/attendance/days').expect(200);expect(attendanceDayListResponseSchema.parse(own.body).total).toBe(2);const other=(await runtimePool.query<{id:string}>('select id from attendance_days where employee_id<>$1 limit 1',[employeeId])).rows[0]!;await agent.get(`/api/attendance/days/${other.id}`).expect(403);await agent.post('/api/auth/logout').set('x-csrf-token',csrf).expect(204);expect((await runtimePool.query('select id from push_subscriptions where enabled')).rowCount).toBe(0);}finally{vi.useRealTimers()}});

 it('autoriza, registra, descuenta permisos y protege la tarifa',async()=>{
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
  const day=3*86400000;
  const start=+checkOutAt+day;
  const send=(type:'CHECK_IN'|'CHECK_OUT'|'OVERTIME_START'|'TEMPORARY_EXIT'|'TEMPORARY_RETURN',time:number)=>attendance.registerMovement({employeeId,type,...coords,effectiveAt:new Date(time),receivedAt:new Date(time),...(type==='TEMPORARY_EXIT'?{reason:'test'}:{})});
  await send('CHECK_IN',+checkInAt+day);
  await expect(send('OVERTIME_START',start-3600000)).rejects.toMatchObject({code:'OVERTIME_NOT_AVAILABLE_YET'});
  expect((await balance(runtimePool,employeeId,new Date(start))).info.canStart).toBe(true);
  await send('OVERTIME_START',start);
  await expect(send('OVERTIME_START',start+60000)).rejects.toMatchObject({code:'OVERTIME_ALREADY_STARTED'});
  await send('TEMPORARY_EXIT',start+600000);
  await send('TEMPORARY_RETURN',start+1200000);
  await send('CHECK_OUT',start+3600000);
  expect((await periods(runtimePool,employeeId))[0]).toMatchObject({status:'COMPLETED',recognizedMinutes:50,permissionMinutes:10});
  const result=await agent.get('/api/overtime/estimates').expect(200);
  expect(result.text).toContain('83.33');
 const reports=new ReportService(runtimePool,new Date(start+7200000));
 const date=(await periods(runtimePool,employeeId))[0]!.workDate;
 const filters={employeeId,from:date,to:date,view:'EFFECTIVE' as const};
 expect((await reports.reportRows('OVERTIME_ESTIMATES',filters)).rows[0]).toMatchObject({amount:'83.33',grandTotal:'83.33'});
 const weekly=(await reports.reportRows('WEEKLY_SUMMARY',filters)).rows[0];
 expect(weekly).toMatchObject({partialWeek:true,metrics:{ordinaryMinutes:385,overtimeMinutes:50,totalMinutes:435,availableMinutes:430}});
 expect(JSON.stringify(weekly)).not.toContain('hourlyRate');
 expect((await reports.reportRows('MEALS',filters)).rows[0]?.meal?.scheduledMinutes).toBe(150);
  expect((await agent.get('/api/overtime/periods').expect(200)).text).not.toContain('hourlyRate');
  await send('CHECK_IN',+checkInAt+day+86400000);
  await send('OVERTIME_START',start+86400000);
  await runtimePool.query("update jobs set run_at=now()-interval '2 days' where logical_key like 'overtime-close:%' and state='PENDING' and payload->>'attendanceDayId' in(select attendance_day_id::text from attendance_overtime_periods where status='ACTIVE')");
  await new AttendanceAutoCloseScheduler(runtimePool,events,logger,60000).runOnce();
  expect((await periods(runtimePool,employeeId))[0]).toMatchObject({status:'AUTO_CLOSED',recognizedMinutes:240});
 });
});
