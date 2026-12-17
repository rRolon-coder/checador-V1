import { createHash,generateKeyPairSync,randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import { authenticatedSessionSchema,csrfResponseSchema } from '@checador/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import ExcelJS from 'exceljs';
import { Pool,type PoolClient } from 'pg';
import request from 'supertest';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';

import { createApp } from '../src/app.js';
import type { Environment } from '../src/config/env.js';
import { createLogger } from '../src/logger.js';
import { AttendanceService } from '../src/modules/attendance/attendance-service.js';
import { CorrectionService } from '../src/modules/corrections/correction-service.js';
import { EmployeeService } from '../src/modules/employees/employee-service.js';
import { materialFromPrivateKey } from '../src/modules/integrity/crypto.js';
import { IntegrityEventService } from '../src/modules/integrity/event-service.js';
import { SigningKeyService } from '../src/modules/integrity/key-service.js';
import { AttendanceAutoCloseScheduler } from '../src/modules/jobs/attendance-auto-close-scheduler.js';
import { createExcelReport,createPdfReport } from '../src/modules/reports/report-export.js';
import { ReportService } from '../src/modules/reports/report-service.js';
import { UserService } from '../src/modules/users/user-service.js';

const databaseUrl=process.env.TEST_PHASE7_DATABASE_URL;const integrationDescribe=databaseUrl===undefined?describe.skip:describe.sequential;

integrationDescribe('fase 7 con calendario histórico y PostgreSQL real',()=>{
  const migrationPool=new Pool({connectionString:databaseUrl});const pool=new Pool({connectionString:databaseUrl,options:'-c role=checador_runtime'});const material=materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);const events=new IntegrityEventService(pool,{getMaterial:()=>Promise.resolve(material)});const attendance=new AttendanceService(pool,events);const corrections=new CorrectionService(pool,events);const reports=new ReportService(pool);const employees=new EmployeeService(pool,events);const users=new UserService(pool);const logger=createLogger('silent');const suffix=randomUUID().slice(0,8);
  const environment:Environment={NODE_ENV:'test',HOST:'127.0.0.1',PORT:3000,DATABASE_URL:databaseUrl??'postgresql://invalid',DATABASE_RUNTIME_ROLE:'checador_runtime',SIGNING_PRIVATE_KEY_PATH:'./invalid.pem',CHECKPOINT_SCHEDULER_ENABLED:false,CHECKPOINT_POLL_INTERVAL_MS:60_000,JOB_SCHEDULER_ENABLED:false,JOB_POLL_INTERVAL_MS:60_000,SESSION_SECRET:'phase7-integration-session-secret-at-least-32-characters',SESSION_TTL_MS:28_800_000,SESSION_COOKIE_NAME:'checador.phase7.sid',TRUST_PROXY_HOPS:0,LOGIN_MAX_ATTEMPTS:5,LOGIN_WINDOW_MINUTES:15,LOGIN_BLOCK_MINUTES:15,LOG_LEVEL:'silent'};
  const timezone='America/Mexico_City';const hash=(value:string)=>createHash('sha256').update(value).digest('hex');const coords={latitude:19.432608,longitude:-99.133209};
  let actorId:string;let employeeId:string;let workScheduleId:string;let workScheduleVersionId:string;let workAssignmentId:string;let zoneId:string;let zoneVersionId:string;let zoneAssignmentId:string;let admin:{username:string;password:string};let auditor:{username:string;password:string};let employeeAccount:{username:string;password:string};let dates:Record<string,string>;
  const date=(offset:number)=>Temporal.Now.instant().toZonedDateTimeISO(timezone).toPlainDate().add({days:offset}).toString();
  const instant=(localDate:string,time:string)=>new Date(Temporal.PlainDate.from(localDate).toPlainDateTime(time).toZonedDateTime(timezone).toInstant().epochMilliseconds);
  async function historical(eventType:string,effectiveAt:Date,operation:(client:PoolClient,eventId:string,recordedAt:string)=>Promise<void>){await events.append({eventType,effectiveAt,actor:{type:'SYSTEM',userId:null},source:'SYSTEM',references:[],data:{fixture:true}},async(client,event)=>operation(client,event.payload.eventId,event.payload.recordedAt));}
  async function movement(localDate:string,type:'CHECK_IN'|'TEMPORARY_EXIT'|'TEMPORARY_RETURN'|'CHECK_OUT',time:string,reason?:string){const at=instant(localDate,time);return attendance.registerMovement({employeeId,type,effectiveAt:at,receivedAt:at,...coords,...(reason?{reason}:{})});}
  async function login(username:string,password:string){const agent=request.agent(createApp({pool,environment,logger,integrityEvents:events}));let csrf=csrfResponseSchema.parse((await agent.get('/api/auth/csrf')).body).csrfToken;const logged=await agent.post('/api/auth/login').set('x-csrf-token',csrf).send({username,password}).expect(200);csrf=authenticatedSessionSchema.parse(logged.body).csrfToken;const definitive=`Def-${randomUUID()}-Aa1`;await agent.post('/api/auth/change-password').set('x-csrf-token',csrf).send({currentPassword:password,newPassword:definitive}).expect(200);return agent;}

  beforeAll(async()=>{
    const database=await migrationPool.query<{name:string}>('select current_database() name');if(!database.rows[0]?.name.endsWith('_test'))throw new Error('TEST_PHASE7_DATABASE_URL debe terminar en _test.');await migrate(drizzle(migrationPool),{migrationsFolder:'./drizzle'});await new SigningKeyService(migrationPool).initialize(material,timezone);
    dates={missing:date(-9),temporary:date(-8),administrative:date(-7),justified:date(-6),complete:date(-5),incomplete:date(-4),rest:date(-2),today:date(0),future:date(1)};
    actorId=randomUUID();await pool.query("insert into users(id,username,display_name,password_hash,enabled,must_change_password)values($1,$2,'Fixture admin','test-only',true,false)",[actorId,`phase7_fixture_${suffix}`]);await pool.query("insert into user_roles(user_id,role)values($1,'ADMIN')",[actorId]);
    employeeId=randomUUID();await pool.query('insert into employees(id,employee_number,full_name,created_at,updated_at)values($1,$2,$3,$4,$4)',[employeeId,`P7-${suffix}`,'Trabajadora Reportes',instant(date(-12),'00:00')]);
    await historical('FIXTURE_STATUS',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>{const content={status:'ACTIVE'};await client.query("insert into employee_status_versions(id,employee_id,previous_status,status,reason,effective_from,suspension_end_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,null,'ACTIVE',null,$3,null,$4,null,$5::jsonb,$6,$7,$8)",[randomUUID(),employeeId,instant(date(-12),'00:00'),recordedAt,JSON.stringify(content),JSON.stringify(content),hash('status-active'),eventId]);});
    workScheduleId=randomUUID();const restScheduleId=randomUUID();await pool.query('insert into schedules(id)values($1),($2)',[workScheduleId,restScheduleId]);workScheduleVersionId=randomUUID();const restVersionId=randomUUID();
    await historical('FIXTURE_WORK_SCHEDULE',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>{await client.query("insert into schedule_versions(id,schedule_id,version,name,enabled,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,1,'Horario laboral',true,$3,$4,null,'{}','{}',$5,$6)",[workScheduleVersionId,workScheduleId,date(-12),recordedAt,hash('work-schedule'),eventId]);for(let weekday=1;weekday<=7;weekday++)await client.query("insert into schedule_version_days(version_id,weekday,is_workday,start_time,end_time)values($1,$2,true,'09:00','18:00')",[workScheduleVersionId,weekday]);});
    await historical('FIXTURE_REST_SCHEDULE',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>{await client.query("insert into schedule_versions(id,schedule_id,version,name,enabled,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,1,'Descanso temporal',true,$3,$4,null,'{}','{}',$5,$6)",[restVersionId,restScheduleId,date(-12),recordedAt,hash('rest-schedule'),eventId]);for(let weekday=1;weekday<=7;weekday++)await client.query('insert into schedule_version_days(version_id,weekday,is_workday,start_time,end_time)values($1,$2,false,null,null)',[restVersionId,weekday]);});
    workAssignmentId=randomUUID();await historical('FIXTURE_ASSIGN_WORK',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>client.query("insert into employee_schedule_assignments(id,employee_id,schedule_id,action,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,$3,'ASSIGN',$4,$5,null,'{}','{}',$6,$7)",[workAssignmentId,employeeId,workScheduleId,date(-12),recordedAt,hash('assign-work-1'),eventId]).then(()=>undefined));
    await historical('FIXTURE_ASSIGN_REST',instant(date(-3),'00:00'),async(client,eventId,recordedAt)=>client.query("insert into employee_schedule_assignments(id,employee_id,schedule_id,action,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,$3,'ASSIGN',$4,$5,null,'{}','{}',$6,$7)",[randomUUID(),employeeId,restScheduleId,date(-3),recordedAt,hash('assign-rest'),eventId]).then(()=>undefined));
    await historical('FIXTURE_ASSIGN_WORK_AGAIN',instant(dates.today!,'00:00'),async(client,eventId,recordedAt)=>client.query("insert into employee_schedule_assignments(id,employee_id,schedule_id,action,effective_from_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,$3,'ASSIGN',$4,$5,null,'{}','{}',$6,$7)",[randomUUID(),employeeId,workScheduleId,dates.today,recordedAt,hash('assign-work-2'),eventId]).then(()=>undefined));
    await historical('FIXTURE_SETTINGS',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>client.query("insert into settings_versions(id,version,effective_from_date,entry_late_minutes,exit_early_minutes,cutoff_grace_minutes,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,1,$2,10,10,120,$3,null,'{}','{}',$4,$5)",[randomUUID(),date(-12),recordedAt,hash('settings'),eventId]).then(()=>undefined));
    zoneId=randomUUID();zoneVersionId=randomUUID();zoneAssignmentId=randomUUID();await pool.query('insert into zones(id)values($1)',[zoneId]);
    await historical('FIXTURE_ZONE',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>client.query("insert into zone_versions(id,zone_id,version,name,description,latitude,longitude,radius_meters,enabled,effective_from,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,1,'Zona reportes',null,$3,$4,100,true,$5,$6,null,'{}','{}',$7,$8)",[zoneVersionId,zoneId,String(coords.latitude),String(coords.longitude),instant(date(-12),'00:00'),recordedAt,hash('zone'),eventId]).then(()=>undefined));
    await historical('FIXTURE_ZONE_ASSIGNMENT',instant(date(-12),'00:00'),async(client,eventId,recordedAt)=>client.query("insert into employee_zone_assignment_events(id,employee_id,zone_id,action,effective_from,recorded_at,actor_id,content,canonical_content,content_hash,event_id)values($1,$2,$3,'GRANT',$4,$5,null,'{}','{}',$6,$7)",[zoneAssignmentId,employeeId,zoneId,instant(date(-12),'00:00'),recordedAt,hash('zone-assignment'),eventId]).then(()=>undefined));
    await movement(dates.temporary!,'CHECK_IN','09:20');await movement(dates.temporary!,'TEMPORARY_EXIT','12:00','Diligencia');await movement(dates.temporary!,'TEMPORARY_RETURN','12:30');await movement(dates.temporary!,'CHECK_OUT','18:10');
    await movement(dates.complete!,'CHECK_IN','09:05');await movement(dates.complete!,'CHECK_OUT','17:30');
    await movement(dates.incomplete!,'CHECK_IN','09:00');const closer=new AttendanceAutoCloseScheduler(pool,events,logger,60_000);for(let attempt=0;attempt<5;attempt++){if(!await closer.runOnce())break;}
    await corrections.intervene(actorId,'COMPLETE',{employeeId,workDate:dates.administrative!,scope:'DAY',reason:'Jornada omitida reconocida',expectedRevision:0,movements:[{type:'CHECK_IN',effectiveAt:instant(dates.administrative!,'09:00').toISOString()},{type:'CHECK_OUT',effectiveAt:instant(dates.administrative!,'18:00').toISOString()}]});
    await corrections.intervene(actorId,'JUSTIFY',{employeeId,workDate:dates.justified!,scope:'DAY',reason:'Incidencia documentada',expectedRevision:0});
    const adminPassword=`Admin-${randomUUID()}-Aa1`;const auditorPassword=`Aud-${randomUUID()}-Aa1`;const employeePassword=`Emp-${randomUUID()}-Aa1`;
    const adminUser=await users.create(actorId,{username:`p7_admin_${suffix}`,displayName:'Admin reportes',temporaryPassword:adminPassword,roles:['ADMIN']});const auditorUser=await users.create(actorId,{username:`p7_aud_${suffix}`,displayName:'Auditor reportes',temporaryPassword:auditorPassword,roles:['AUDITOR']});const employeeUser=await users.create(actorId,{username:`p7_emp_${suffix}`,displayName:'Empleado reportes',temporaryPassword:employeePassword,roles:['EMPLOYEE']});await employees.linkAccount(actorId,employeeId,employeeUser.id);admin={username:adminUser.username,password:adminPassword};auditor={username:auditorUser.username,password:auditorPassword};employeeAccount={username:employeeUser.username,password:employeePassword};
  });
  afterAll(async()=>{await pool.end();await migrationPool.end();});

  it('resuelve calendario histórico, descanso, día actual y futuro sin fabricar ausencias',async()=>{const result=await reports.calendar({from:dates.missing!,to:dates.future!,employeeId,page:1,pageSize:100});const byDate=new Map(result.items.map(item=>[item.localDate,item]));expect(byDate.get(dates.missing!)?.category).toBe('WORKDAY_NO_RECORD');expect(byDate.get(dates.rest!)?.category).toBe('REST_DAY');expect(byDate.get(dates.today!)?.category).toBe('CURRENT_IN_PROGRESS');expect(byDate.get(dates.future!)?.category).toBe('FUTURE');expect(byDate.get(dates.justified!)?.category).toBe('JUSTIFIED');});

  it('calcula métricas efectivas, originales, clasificaciones y duraciones conocidas',async()=>{const effective=await reports.statistics({from:dates.missing!,to:dates.today!,employeeId,view:'EFFECTIVE'});const original=await reports.statistics({from:dates.missing!,to:dates.today!,employeeId,view:'ORIGINAL'});expect(effective.days.withRecord).toBeGreaterThan(original.days.withRecord);expect(effective.days.justified).toBe(1);expect(effective.entries.late).toBe(1);expect(effective.exits.early).toBe(1);expect(effective.exits.afterSchedule).toBe(1);expect(effective.temporaryExits).toMatchObject({total:1,knownDurationCount:1,knownDurationMinutes:30});expect(effective.days.incomplete).toBe(1);expect(effective.dayDurations.knownCount).toBeGreaterThan(0);expect(effective.series.some(item=>item.localDate===dates.future)).toBe(false);});

  it('genera JSON, Excel y PDF desde las mismas filas',async()=>{const filters={from:dates.missing!,to:dates.today!,employeeId,view:'EFFECTIVE' as const};const data=await reports.reportRows('ATTENDANCE',filters);const json=await reports.report('ATTENDANCE',{...filters,page:1,pageSize:100});expect(json.total).toBe(data.rows.length);const excel=await createExcelReport('ATTENDANCE',filters,data.rows,data.generatedAt);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(excel as never);expect(workbook.worksheets[0]?.rowCount).toBe(data.rows.length+5);const pdf=await createPdfReport('ATTENDANCE',filters,data.rows,data.generatedAt);expect(pdf.subarray(0,4).toString()).toBe('%PDF');});

  it('mantiene disponibles los cinco catálogos y sus filtros compartidos',async()=>{const filters={from:dates.missing!,to:dates.today!,employeeId,view:'EFFECTIVE' as const};expect((await reports.reportRows('ATTENDANCE',filters)).rows.length).toBeGreaterThan(0);expect((await reports.reportRows('PUNCTUALITY',{...filters,classification:'LATE'})).rows.every(row=>row.classification==='LATE')).toBe(true);expect((await reports.reportRows('TEMPORARY_EXITS',filters)).rows).toHaveLength(1);expect((await reports.reportRows('INCIDENTS',filters)).rows.length).toBeGreaterThan(0);expect((await reports.reportRows('INTERVENTIONS',{...filters,interventionAction:'JUSTIFY'})).rows).toHaveLength(1);});

  it('separa incidencias, valida revisión y revoca sin alterar la evidencia',async()=>{
    const workDate=dates.temporary!;
    const base={employeeId,workDate,reason:'Prueba'};
    const history=await corrections.detail(employeeId,workDate);
    const exit=history.original!.movements.at(-1)!;
    const corrected=await corrections.intervene(actorId,'CORRECT',{...base,expectedRevision:0,movementId:exit.id,changes:{effectiveAt:instant(workDate,'17:00').toISOString()}});
    expect(corrected.incidents).toHaveLength(2);
    const ref={type:'LATE_ENTRY',movementId:history.original!.movements[0]!.id};
    const request={...base,scope:'DAY' as const,expectedRevision:1,incidents:[ref]};
    const partial=await corrections.intervene(actorId,'JUSTIFY',request);
    expect(partial.justificationStatus).toBe('PARTIAL');
    expect(partial.original).toEqual(history.original);
    await expect(corrections.intervene(actorId,'JUSTIFY',request)).rejects.toMatchObject({code:'INCIDENT_CONFLICT'});
    const q={employeeId,from:workDate,to:workDate,view:'EFFECTIVE' as const};
    const rows=await reports.reportRows('INCIDENTS',{...q,justified:'false'});
    expect(rows.rows.map(x=>x.incidentTypes)).toEqual([['EARLY_EXIT']]);
    const full=await corrections.intervene(actorId,'JUSTIFY',{...base,scope:'DAY',expectedRevision:2});
    expect(full.justificationStatus).toBe('FULL');
    const revoke={...base,justificationId:partial.interventions.at(-1)!.id,expectedRevision:3};
    const revoked=await corrections.intervene(actorId,'REVOKE_JUSTIFICATION',revoke);
    expect(revoked.justificationStatus).toBe('PARTIAL');
    await expect(corrections.intervene(actorId,'REVOKE_JUSTIFICATION',{...revoke,expectedRevision:4})).rejects.toMatchObject({code:'JUSTIFICATION_NOT_ACTIVE'});
    const restored=await corrections.intervene(actorId,'CORRECT',{...base,expectedRevision:4,movementId:exit.id,changes:{effectiveAt:exit.effectiveAt}});
    expect(restored.incidents).toContainEqual(expect.objectContaining({type:'EARLY_EXIT',status:'RESOLVED_BY_CORRECTION'}));
  });
  it('revoca una ausencia sin inventar jornada',async()=>{
    const workDate=dates.justified!;
    const before=await corrections.detail(employeeId,workDate);
    const result=await corrections.intervene(actorId,'REVOKE_JUSTIFICATION',{employeeId,workDate,reason:'Error',expectedRevision:1,justificationId:before.interventions[0]!.id});
    expect(result.effective?.disposition).toBe('NO_RECORD');
    expect(result.justificationStatus).toBe('NONE');
    expect(result.original).toBeNull();
  });
  it('aplica permisos y cubre historial suspendido e inactivo',async()=>{const adminAgent=await login(admin.username,admin.password);const auditorAgent=await login(auditor.username,auditor.password);const employeeAgent=await login(employeeAccount.username,employeeAccount.password);const query={from:dates.missing!,to:dates.today!,employeeId};await auditorAgent.get('/api/analytics/reports/OVERTIME_ESTIMATES').query(query).expect(403);
 await auditorAgent.get('/api/analytics/reports/%4FVERTIME_ESTIMATES/export').query({...query,format:'pdf'}).expect(403);
 for(const type of ['MEALS','OVERTIME','OVERTIME_ESTIMATES','WEEKLY_SUMMARY'])await adminAgent.get('/api/analytics/reports/'+type).query(query).expect(200);
 await adminAgent.get('/api/analytics/dashboard/workers').query({date:dates.today}).expect(200);
 await adminAgent.get('/api/analytics/dashboard/statistics').query(query).expect(200);await auditorAgent.get('/api/analytics/reports/ATTENDANCE/export').query({...query,format:'xlsx'}).expect(200).expect('content-type',/spreadsheet/);await employeeAgent.get('/api/analytics/dashboard/statistics').query(query).expect(403);await employees.changeStatus(actorId,employeeId,{status:'SUSPENDED',reason:'Suspensión de prueba'});await employeeAgent.get('/api/attendance/history').query({from:dates.missing!,to:dates.today!}).expect(200);await employees.changeStatus(actorId,employeeId,{status:'INACTIVE',reason:'Inactivación de prueba'});await employeeAgent.get('/api/attendance/history').query({from:dates.missing!,to:dates.today!}).expect(403);});
});
