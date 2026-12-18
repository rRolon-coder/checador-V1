import {randomBytes,randomUUID} from 'node:crypto';
import {Temporal} from '@js-temporal/polyfill';
import {Router,type Request} from 'express';
import type {Pool} from 'pg';
import {authorizationInputSchema,authorizationSchema,rateInputSchema,rateSchema,overtimeQuerySchema,periodSchema,estimateSchema,overtimePage,overtimeBalanceSchema,idSchema} from '@checador/contracts';
import type {IntegrityEventService} from '../integrity/event-service.js';
import {prepareHistoricalVersion,getInstallationTimezone,isPgError} from '../phase3/historical.js';
import {syncReminders} from '../push/reminders.js';
import {requireAuthentication,requireRoles} from '../auth/auth-middleware.js';
import type {UserService} from '../users/user-service.js';
import type {AttendanceService} from '../attendance/attendance-service.js';
import {requireCsrf} from '../../shared/session.js';
import {ApiError} from '../../shared/errors.js';
import {balance,money,periods} from './service.js';

export function overtimeRouter(pool:Pool,users:UserService,events:IntegrityEventService,attendance:AttendanceService,push=false){
 const r=Router();
 const admin=requireRoles('ADMIN'),read=requireRoles('ADMIN','AUDITOR'),self=requireRoles('EMPLOYEE');
 const account=requireAuthentication(users);
 const employee='/employees/:id/overtime',mine='/attendance/me/overtime',rate='/settings/overtime-rate';
 const own=async(req:Request)=>{
  const id=await attendance.employeeIdForUser(req.authUser!.id);
  if(!id)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','Sin trabajador vinculado.');
  await attendance.assertEmployeeWebAccess(id);
  return id;
 };
 const authHistory=async(id:string)=>(await pool.query<{effectiveFrom:Date}>(`select a.id,a.employee_id "employeeId",a.enabled "overtimeEnabled",a.actor_id "actorId",
 a.effective_from "effectiveFrom",row_number() over(order by e.sequence)::int version from employee_overtime_authorization_versions a join integrity_events e using(event_id) where a.employee_id=$1 order by e.sequence desc`,[id])).rows.map(row=>authorizationSchema.parse({...row,effectiveFrom:row.effectiveFrom.toISOString()}));
 const today=async()=>Temporal.Now.plainDateISO(await getInstallationTimezone(pool));
 const rates=async()=>(await pool.query<{id:string;cents:string;date:string}>('select id,cents,effective_from_date::text date from overtime_rate_versions order by effective_from_date desc')).rows.map(row=>rateSchema.parse({id:row.id,currency:'MXN',hourlyRate:money(Number(row.cents)),effectiveFromDate:row.date}));
 r.get(employee,account,read,async(req,res)=>res.json((await balance(pool,idSchema.parse(req.params.id))).info));
 r.get(mine,account,self,async(req,res)=>res.json((await balance(pool,await own(req))).info));
 r.get(employee+'/authorization/history',account,read,async(req,res)=>res.json({items:await authHistory(idSchema.parse(req.params.id))}));
 r.put(employee+'/authorization',account,admin,requireCsrf,async(req,res)=>{
  const employeeId=idSchema.parse(req.params.id),actorId=req.authUser!.id,id=randomUUID(),at=new Date();
  const {overtimeEnabled}=authorizationInputSchema.parse(req.body);
  const v=prepareHistoricalVersion('OVERTIME_AUTHORIZATION',id,at.toISOString(),{employeeId,overtimeEnabled});
  await events.append({eventType:'OVERTIME_AUTHORIZATION_CHANGED',employeeId,actor:{type:'USER',userId:actorId},source:'ADMIN',effectiveAt:at,references:[{type:'OVERTIME_AUTHORIZATION',id,hash:v.contentHash}],data:{overtimeEnabled}},async(db,event)=>{
   if(!(await db.query('select id from employees where id=$1 for update',[employeeId])).rowCount)throw new ApiError(404,'EMPLOYEE_NOT_FOUND','Trabajador inexistente.');
   await db.query('insert into employee_overtime_authorization_versions(id,event_id,actor_id,recorded_at,employee_id,enabled,effective_from,canonical_content,content_hash)values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,event.payload.eventId,actorId,event.payload.recordedAt,employeeId,overtimeEnabled,at,v.canonicalContent,v.contentHash]);
   const b=await balance(db,employeeId,at);
   if(b.day.status==='OPEN'){
    if(b.eligible&&b.closes&&b.closes>b.day.cutoff_at){
     await db.query('update attendance_days set cutoff_at=$2,revision=revision+1 where id=$1',[b.day.id,b.closes]);
     await db.query("update jobs set run_at=$2,state='PENDING',lease_until=null where logical_key=$1 and state<>'COMPLETED'",['attendance-auto-close:'+b.day.id,b.closes]);
    }
    if(push)await syncReminders(db,b.day.id);
   }
  });
  res.json((await authHistory(employeeId)).find(a=>a.id===id));
 });
 r.get(rate,account,admin,async(_req,res)=>{
  const date=(await today()).toString();
  res.json((await rates()).find(v=>v.effectiveFromDate<=date)??null);
 });
 r.get(rate+'/history',account,admin,async(_req,res)=>res.json({items:await rates()}));
 r.post(rate,account,admin,requireCsrf,async(req,res)=>{
  const input=rateInputSchema.parse(req.body),actorId=req.authUser!.id,id=randomUUID();
  const date=(await today()).add({days:1}),nonce=randomBytes(32).toString('hex');
  const version=prepareHistoricalVersion('OVERTIME_RATE',id,date.toString(),{...input,nonce});
  try{
   await events.append({eventType:'OVERTIME_RATE_CHANGED',source:'ADMIN',actor:{type:'USER',userId:actorId},effectiveAt:new Date(date.toZonedDateTime(await getInstallationTimezone(pool)).epochMilliseconds),references:[{type:'OVERTIME_RATE_COMMITMENT',id,hash:version.contentHash}],data:{}},async(db,e)=>{
    await db.query('insert into overtime_rate_versions(id,event_id,actor_id,recorded_at,effective_from_date,cents,nonce,commitment)values($1,$2,$3,$4,$5,$6,$7,$8)',[id,e.payload.eventId,actorId,e.payload.recordedAt,date.toString(),input.hourlyRate.replace('.',''),nonce,version.contentHash]);
   });
  }catch(error){if(isPgError(error,'23505'))throw new ApiError(409,'RATE_CONFLICT','Ya existe tarifa para esa fecha.');throw error}
  res.status(201).json(rateSchema.parse({...input,id,effectiveFromDate:date.toString()}));
 });
 r.get('/overtime/balances',account,read,async(req,res)=>{
  const {page,pageSize,employeeId}=overtimeQuerySchema.parse(req.query);
  const rows=(await pool.query<{id:string}>('select id from employees where $1::uuid is null or id=$1 order by id',[employeeId??null])).rows;
  const items=await Promise.all(rows.slice((page-1)*pageSize,page*pageSize).map(async e=>(await balance(pool,e.id)).info));
  res.json(overtimePage(overtimeBalanceSchema).parse({items,page,pageSize,total:rows.length}));
 });
 for(const path of ['/overtime/periods',mine+'/history','/overtime/estimates']){
  const economic=path.endsWith('estimates'),personal=path.startsWith(mine);
  r.get(path,account,economic?admin:personal?self:read,async(req,res)=>{
   const q=overtimeQuerySchema.parse(req.query),{page,pageSize}=q;
   const rows=(await periods(pool,personal?await own(req):q.employeeId,q.from,q.to)).filter(p=>!q.status||p.status===q.status);
   const tariffs=economic?await rates():[];
   const items=rows.slice((page-1)*pageSize,page*pageSize).map(p=>{
    if(!economic)return periodSchema.parse(p);
    const tariff=tariffs.find(t=>t.id===p.rateId);
    return estimateSchema.parse({...p,currency:'MXN',hourlyRate:tariff?.hourlyRate??null,amount:tariff?money(Number(tariff.hourlyRate.replace('.','')),p.recognizedMinutes):null});
   });
   res.json({items,page,pageSize,total:rows.length});
  });
 }
 r.get('/overtime/periods/:id',account,read,async(req,res)=>{
  const id=idSchema.parse(req.params.id);
  const item=(await periods(pool)).find(p=>p.id===id);
  if(!item)throw new ApiError(404,'PERIOD_NOT_FOUND','Periodo inexistente.');
  res.json(periodSchema.parse(item));
 });
 return r;
}
