import { generateKeyPairSync,randomUUID } from 'node:crypto';
import { Temporal } from '@js-temporal/polyfill';
import { authenticatedSessionSchema,csrfResponseSchema } from '@checador/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { createLogger } from '../src/logger.js';
import { createApp } from '../src/app.js';
import type { Environment } from '../src/config/env.js';
import { EmployeeService } from '../src/modules/employees/employee-service.js';
import { EmployeeReactivationScheduler } from '../src/modules/jobs/employee-reactivation-scheduler.js';
import { materialFromPrivateKey } from '../src/modules/integrity/crypto.js';
import { IntegrityEventService } from '../src/modules/integrity/event-service.js';
import { SigningKeyService } from '../src/modules/integrity/key-service.js';
import { ScheduleService } from '../src/modules/schedules/schedule-service.js';
import { SettingsService } from '../src/modules/settings/settings-service.js';
import { ZoneService } from '../src/modules/zones/zone-service.js';
import { UserService } from '../src/modules/users/user-service.js';

const databaseUrl=process.env.TEST_PHASE3_DATABASE_URL;
const integrationDescribe=databaseUrl===undefined?describe.skip:describe.sequential;

integrationDescribe('fase 3 con PostgreSQL real',()=>{
  const suffix=randomUUID().slice(0,8);const migrationPool=new Pool({connectionString:databaseUrl});const runtimePool=new Pool({connectionString:databaseUrl,options:'-c role=checador_runtime'});
  const material=materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);const keyService=new SigningKeyService(migrationPool);const events=new IntegrityEventService(runtimePool,{getMaterial:()=>Promise.resolve(material)});
  const employees=new EmployeeService(runtimePool,events);const schedules=new ScheduleService(runtimePool,events);const zones=new ZoneService(runtimePool,events);const settings=new SettingsService(runtimePool,events);const logger=createLogger('silent');
  let actorId:string;let employeeId:string;let secondEmployeeId:string;
  const environment:Environment={NODE_ENV:'test',HOST:'127.0.0.1',PORT:3000,DATABASE_URL:databaseUrl??'postgresql://invalid',DATABASE_RUNTIME_ROLE:'checador_runtime',SIGNING_PRIVATE_KEY_PATH:'./invalid-test.pem',CHECKPOINT_SCHEDULER_ENABLED:false,CHECKPOINT_POLL_INTERVAL_MS:60_000,JOB_SCHEDULER_ENABLED:false,JOB_POLL_INTERVAL_MS:60_000,SESSION_SECRET:'phase3-integration-session-secret-at-least-32-characters',SESSION_TTL_MS:28_800_000,SESSION_COOKIE_NAME:'checador.phase3.sid',TRUST_PROXY_HOPS:0,LOGIN_MAX_ATTEMPTS:5,LOGIN_WINDOW_MINUTES:15,LOGIN_BLOCK_MINUTES:15,LOG_LEVEL:'silent'};
  const workdays=[1,2,3,4,5].map(weekday=>({weekday,isWorkday:true as const,startTime:'09:00',endTime:'18:00'}));
  const days=[...workdays,{weekday:6,isWorkday:false as const,startTime:null,endTime:null},{weekday:7,isWorkday:false as const,startTime:null,endTime:null}];

  beforeAll(async()=>{const database=await migrationPool.query<{name:string}>('select current_database() name');if(!database.rows[0]?.name.endsWith('_test'))throw new Error('TEST_PHASE3_DATABASE_URL debe terminar en _test.');await migrate(drizzle(migrationPool),{migrationsFolder:'./drizzle'});const installation=await migrationPool.query('select id from installation limit 1');if(installation.rows[0])await keyService.rotate(material,`PHASE3_${suffix}`);else await keyService.initialize(material,'America/Mexico_City');
    actorId=randomUUID();await runtimePool.query(`insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,$3,'test-only',true,false)`,[actorId,`phase3_admin_${suffix}`,`Admin ${suffix}`]);await runtimePool.query(`insert into user_roles(user_id,role)values($1,'ADMIN')`,[actorId]);
  });
  afterAll(async()=>{await runtimePool.end();await migrationPool.end()});

  it('crea trabajadores separados de cuentas y conserva estado inicial firmado',async()=>{const employee=await employees.create(actorId,{employeeNumber:`E-${suffix}-1`,fullName:'Trabajadora Uno'});employeeId=employee.id;const second=await employees.create(actorId,{employeeNumber:`E-${suffix}-2`,fullName:'Trabajador Dos'});secondEmployeeId=second.id;expect(employee.status).toBe('ACTIVE');const stored=await runtimePool.query('select event_id,content_hash from employee_status_versions where employee_id=$1',[employeeId]);expect(stored.rows).toHaveLength(1);});

  it('rechaza vincular auditor y conserva EMPLOYEE en cuentas vinculadas',async()=>{const auditorId=randomUUID();await runtimePool.query(`insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,$3,'test-only',true,false)`,[auditorId,`phase3_aud_${suffix}`,'Auditor']);await runtimePool.query(`insert into user_roles(user_id,role)values($1,'AUDITOR')`,[auditorId]);await expect(employees.linkAccount(actorId,employeeId,auditorId)).rejects.toMatchObject({code:'ACCOUNT_NOT_LINKABLE'});const accountId=randomUUID();await runtimePool.query(`insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,$3,'test-only',true,false)`,[accountId,`phase3_emp_${suffix}`,'Cuenta empleado']);await runtimePool.query(`insert into user_roles(user_id,role)values($1,'EMPLOYEE')`,[accountId]);expect((await employees.linkAccount(actorId,employeeId,accountId)).userId).toBe(accountId);await expect(new UserService(runtimePool).update(actorId,accountId,{roles:['ADMIN']})).rejects.toMatchObject({code:'ACCOUNT_LINKED_TO_EMPLOYEE'});});

  it('normaliza teléfonos y protege unicidad concurrente',async()=>{const phone=`+5255${String(Math.floor(Math.random()*1_000_00000)).padStart(8,'0')}`;const results=await Promise.allSettled([employees.bindPhone(actorId,employeeId,phone),employees.bindPhone(actorId,secondEmployeeId,phone)]);expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);expect(results.filter(result=>result.status==='rejected')).toHaveLength(1);});

  it('crea, versiona y asigna horarios sin ambigüedad',async()=>{const version=await schedules.create(actorId,{name:`Oficina ${suffix}`,days});expect(version.summary?.weeklyOrdinaryMinutes).toBe(2700);await expect(settings.setWorkforce(actorId,{entryLateMinutes:10,exitEarlyMinutes:10,cutoffGraceMinutes:120,weeklyOrdinaryLimitMinutes:2699})).rejects.toMatchObject({code:"WEEKLY_ORDINARY_LIMIT_EXCEEDED"});const assignment=await schedules.assign(actorId,employeeId,version.scheduleId);expect(assignment!.action).toBe('ASSIGN');const localDate=Temporal.Now.instant().toZonedDateTimeISO('America/Mexico_City').toPlainDate().toString();expect(await schedules.getForEmployeeDate(employeeId,localDate)).not.toBeNull();await expect(schedules.createVersion(actorId,version.scheduleId,{name:'Inválido',enabled:true,days:days.map(day=>day.weekday===1?{weekday:1,isWorkday:true,startTime:'22:00',endTime:'06:00'}:day)} as never)).rejects.toBeDefined();});

  it('crea zonas, asigna autorizaciones y conserva hashes',async()=>{const version=await zones.create(actorId,{name:`Zona ${suffix}`,latitude:'19.432608',longitude:'-99.133209',radiusMeters:'75'});const assignment=await zones.assign(actorId,employeeId,version.zoneId,'GRANT');expect(assignment!.contentHash).toMatch(/^[0-9a-f]{64}$/);expect((await employees.getAuthorizedZones(employeeId,new Date())).map(zone=>zone.zoneId)).toContain(version.zoneId);});

  it('inicializa valores globales explícitos y permite versiones futuras',async()=>{const history=await settings.history();if(history.workforce.length===0&&history.whatsapp.length===0)await settings.initialize(actorId);const snapshot=await settings.snapshot();expect(snapshot.workforce).toMatchObject({entryLateMinutes:10,exitEarlyMinutes:10,cutoffGraceMinutes:120});expect(snapshot.whatsapp).toBeNull();expect(snapshot.workforce?.weeklyOrdinaryLimitMinutes).toBe(2880);});

  it('reactiva temporalmente sin sobrescribir cambios posteriores',async()=>{const today=Temporal.Now.instant().toZonedDateTimeISO('America/Mexico_City').toPlainDate().toString();const suspension=await employees.changeStatus(actorId,employeeId,{status:'SUSPENDED',reason:'Prueba temporal',suspensionEndDate:today});await runtimePool.query(`update jobs set run_at=now() where logical_key=$1`,[`employee-reactivation:${suspension!.id}`]);const scheduler=new EmployeeReactivationScheduler(runtimePool,events,logger,60_000);expect(await scheduler.runOnce()).toBe(true);expect((await employees.get(employeeId)).status).toBe('ACTIVE');const secondSuspension=await employees.changeStatus(actorId,employeeId,{status:'SUSPENDED',reason:'Cambio posterior',suspensionEndDate:today});await employees.changeStatus(actorId,employeeId,{status:'INACTIVE',reason:'Baja administrativa'});await runtimePool.query(`update jobs set run_at=now() where logical_key=$1`,[`employee-reactivation:${secondSuspension!.id}`]);expect(await scheduler.runOnce()).toBe(true);expect((await employees.get(employeeId)).status).toBe('INACTIVE');});

  it('rechaza mutaciones de historia con el rol runtime',async()=>{await expect(runtimePool.query(`update employee_status_versions set reason='alterado' where employee_id=$1`,[employeeId])).rejects.toBeDefined();await expect(runtimePool.query(`delete from employee_status_versions where employee_id=$1`,[employeeId])).rejects.toBeDefined();await expect(runtimePool.query('truncate employee_status_versions')).rejects.toBeDefined();});

  it('aplica autenticación, CSRF y permisos por perfil en la API',async()=>{
    const users=new UserService(runtimePool);
    const app=createApp({pool:runtimePool,environment,logger,integrityEvents:events});
    const createSession=async(role:'ADMIN'|'AUDITOR'|'EMPLOYEE')=>{
      const password=`Temporal-${role}-${randomUUID()}-Aa1`;
      const finalPassword=`Definitiva-${role}-${randomUUID()}-Aa1`;
      const user=await users.create(actorId,{username:`phase3_${role.toLowerCase()}_${randomUUID().slice(0,8)}`,displayName:role,temporaryPassword:password,roles:[role]});
      const agent=request.agent(app);
      let token=csrfResponseSchema.parse((await agent.get('/api/auth/csrf')).body).csrfToken;
      const login=await agent.post('/api/auth/login').set('x-csrf-token',token).send({username:user.username,password});
      token=authenticatedSessionSchema.parse(login.body).csrfToken;
      const changed=await agent.post('/api/auth/change-password').set('x-csrf-token',token).send({currentPassword:password,newPassword:finalPassword});
      return{agent,csrf:authenticatedSessionSchema.parse(changed.body).csrfToken};
    };
    const admin=await createSession('ADMIN');const auditor=await createSession('AUDITOR');const employee=await createSession('EMPLOYEE');
    await admin.agent.get('/api/employees').expect(200);
    await admin.agent.post('/api/employees').send({employeeNumber:`NO-CSRF-${suffix}`,fullName:'Sin CSRF'}).expect(403);
    const data={employeeNumber:`API-${suffix}`,fullName:'Desde API',hireDate:'2020-02-29',socialSecurityNumber:'01234567890'};
    const created=await admin.agent.post('/api/employees').set('x-csrf-token',admin.csrf).send(data).expect(201);
    expect(created.body).toMatchObject(data);
    const path='/api/employees/'+(created.body as {id:string}).id;
    const patch=(body:object)=>admin.agent.patch(path).set('x-csrf-token',admin.csrf).send(body);
    await patch({hireDate:'2019-12-31'}).expect(200);
    expect((await admin.agent.get(path).expect(200)).body).toMatchObject({...data,hireDate:'2019-12-31'});
    expect((await auditor.agent.get(path).expect(200)).body).not.toHaveProperty('socialSecurityNumber');
    expect((await admin.agent.get('/api/employees').expect(200)).text).not.toContain('socialSecurityNumber');
    const duplicate=await admin.agent.post('/api/employees').set('x-csrf-token',admin.csrf)
      .send({...data,employeeNumber:`DUP-${suffix}`}).expect(409);
    expect(duplicate.body).toMatchObject({code:'EMPLOYEE_NSS_CONFLICT'});
    expect((await runtimePool.query('select 1 from integrity_events where canonical_payload like $1',
      ['%'+data.socialSecurityNumber+'%'])).rowCount).toBe(0);
    expect((await patch({hireDate:null,socialSecurityNumber:null}).expect(200)).body)
      .toMatchObject({hireDate:null,socialSecurityNumber:null});
    await auditor.agent.get('/api/employees').expect(200);
    await auditor.agent.post('/api/employees').set('x-csrf-token',auditor.csrf).send({employeeNumber:'DENIED',fullName:'Denegado'}).expect(403);
    await employee.agent.get('/api/employees').expect(403);
  });
});
