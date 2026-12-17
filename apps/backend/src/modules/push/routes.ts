import {createHash,randomBytes} from 'node:crypto';
import {Router,type Request} from 'express';
import type {Pool,PoolClient} from 'pg';
import {idSchema,pushConfigSchema,pushDeviceSchema,pushInputSchema,pushListSchema} from '@checador/contracts';
import type {Environment} from '../../config/env.js';
import {ApiError} from '../../shared/errors.js';
import {requireCsrf} from '../../shared/session.js';
import {requireAuthentication,requireRoles} from '../auth/auth-middleware.js';
import type {UserService} from '../users/user-service.js';
import {validateTarget} from './provider.js';
import {queueDelivery} from './reminders.js';

export async function transaction<T>(pool:Pool,work:(db:PoolClient)=>Promise<T>){
 const db=await pool.connect();
 try{await db.query('begin');const result=await work(db);await db.query('commit');return result}
 catch(error){await db.query('rollback');throw error}finally{db.release()}
}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const browser=(req:Request)=>req.headers.cookie?.match(/(?:^|; *)push_browser=([a-f0-9]{64})(?:;|$)/)?.[1];
export const revokeSql="update push_subscriptions set enabled=false,endpoint=null,p256dh=null,auth=null,revocation_reason='REVOKED',revoked_at=now(),updated_at=now() where enabled and ";
export async function logoutPush(pool:Pool,req:Request,keepUser?:string){
 const token=browser(req);
 if(token)await pool.query(revokeSql+'browser_hash=$1 and user_id is distinct from $2',[digest(token),keepUser??null]);
}
type Device={id:string;device_label:string|null;enabled:boolean;created_at:Date;last_success_at:Date|null};
const device=(d:Device)=>pushDeviceSchema.parse({id:d.id,deviceLabel:d.device_label,enabled:d.enabled,createdAt:d.created_at.toISOString(),lastSuccessAt:d.last_success_at?.toISOString()??null});
export function pushRouter(pool:Pool,users:UserService,env:Environment){
 const r=Router();
 r.use(requireAuthentication(users),requireRoles('EMPLOYEE'),async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(!(await pool.query('select id from employees where user_id=$1',[req.authUser!.id])).rowCount)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','Sin trabajador vinculado.');
  next();
 });
 r.get('/config',(_req,res)=>res.json(pushConfigSchema.parse({enabled:!!env.PUSH_ENABLED,publicKey:env.PUSH_ENABLED?env.PUSH_VAPID_PUBLIC_KEY??null:null})));
 r.get('/subscriptions',async(req,res)=>{
  const rows=await pool.query<Device>('select id,device_label,enabled,created_at,last_success_at from push_subscriptions where user_id=$1 and enabled and (expires_at is null or expires_at>now())',[req.authUser!.id]);
  res.json(pushListSchema.parse({items:rows.rows.map(device)}));
 });
 r.use(requireCsrf);
 r.delete('/subscriptions/:id',async(req,res)=>{
  await pool.query(revokeSql+'user_id=$1 and id=$2',[req.authUser!.id,idSchema.parse(req.params.id)]);
  res.status(204).end();
 });
 r.use((_req,_res,next)=>{if(!env.PUSH_ENABLED)throw new ApiError(409,'PUSH_DISABLED','Avisos desactivados.');next()});
 r.post('/subscriptions',async(req,res)=>{
  const data=pushInputSchema.parse(req.body);
  validateTarget({endpoint:data.endpoint,...data.keys});
  if(data.expirationTime!==null&&(data.expirationTime<=Date.now()||data.expirationTime>8640000000000000))throw new ApiError(400,'PUSH_EXPIRED','Suscripción caducada.');
  const token=browser(req)??randomBytes(32).toString('hex');
  const result=await transaction(pool,async db=>{
   const uid=req.authUser!.id;
   await db.query('select pg_advisory_xact_lock(hashtext($1))',[digest(data.endpoint)]);
   const owner=(await db.query<{id:string}>('select id from employees where user_id=$1 for update',[uid])).rows[0];
   if(!owner)throw new ApiError(403,'ACCESS_DENIED','Cuenta sin trabajador.');
   const hash=digest(data.endpoint);
   const existing=(await db.query<{browser_hash:string;enabled:boolean}>('select browser_hash,enabled from push_subscriptions where endpoint_hash=$1 for update',[hash])).rows[0];
   if(existing?.enabled&&existing.browser_hash!==digest(token))throw new ApiError(409,'PUSH_CONFLICT','Renueva la suscripción del navegador.');
   await db.query(revokeSql+'browser_hash=$1 and endpoint_hash<>$2',[digest(token),hash]);

   return (await db.query<Device>(`insert into push_subscriptions(user_id,employee_id,browser_hash,endpoint_hash,endpoint,p256dh,auth,device_label,expires_at)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(endpoint_hash) do update set
    user_id=excluded.user_id,employee_id=excluded.employee_id,browser_hash=excluded.browser_hash,
    endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,last_success_at=case when push_subscriptions.user_id=excluded.user_id then push_subscriptions.last_success_at end,device_label=excluded.device_label,
    enabled=true,expires_at=excluded.expires_at,revoked_at=null,revocation_reason=null,updated_at=case when push_subscriptions.enabled and push_subscriptions.user_id=excluded.user_id then push_subscriptions.updated_at else now() end returning *`,
    [uid,owner.id,digest(token),hash,data.endpoint,data.keys.p256dh,data.keys.auth,data.deviceLabel??null,data.expirationTime?new Date(data.expirationTime):null])).rows[0]!;
  });
  res.cookie('push_browser',token,{httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax',maxAge:31536000000});
  res.status(201).json(device(result));
 });
 r.post('/subscriptions/:id/test',async(req,res)=>{
  await transaction(pool,async db=>{
   const uid=req.authUser!.id,id=idSchema.parse(req.params.id);
   await db.query('select pg_advisory_xact_lock(hashtext($1))',[uid]);
   if(!(await db.query('select id from push_subscriptions where id=$1 and user_id=$2 and enabled',[id,uid])).rowCount)throw new ApiError(404,'PUSH_NOT_FOUND','Suscripción no disponible.');
   if((await db.query("select 1 from push_deliveries d join push_subscriptions s on d.subscription_id=s.id where s.user_id=$1 and d.notification_type='TEST' and d.created_at>now()-interval '1 minute'",[uid])).rowCount)throw new ApiError(429,'PUSH_RATE_LIMIT','Espera un minuto.');
   await queueDelivery(db,id,null,'TEST',new Date(Date.now()+60000));
  });
  res.status(202).end();
 });
 return r;
}
