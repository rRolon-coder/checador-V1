import {randomUUID} from 'node:crypto';
import {mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {it,expect} from 'vitest';
import request from 'supertest';
import JSZip from 'jszip';
import {z} from 'zod';
import {authenticatedSessionSchema,csrfResponseSchema,signedRecordSchema,extractionSchema,type Role} from '@checador/contracts';
import {createApp} from '../src/app.js';
import {parseEnvironment} from '../src/config/env.js';
import {createLogger} from '../src/logger.js';
import {SigningKeyService} from '../src/modules/integrity/key-service.js';
import {generateSigningKeyFiles,loadSigningKey,sha256,verifyHashSignature} from '../src/modules/integrity/crypto.js';
import {canonicalizeJson} from '../src/modules/integrity/canonical.js';
import {IntegrityEventService} from '../src/modules/integrity/event-service.js';
import {EmployeeService} from '../src/modules/employees/employee-service.js';
import {CorrectionService} from '../src/modules/corrections/correction-service.js';
import {UserService} from '../src/modules/users/user-service.js';
import {generateEvidence} from '../src/modules/exports/package.js';

it('rechaza límites incompletos, invertidos o imprecisos',()=>{
 for(const sequenceTo of [undefined,'1',3,'9223372036854775808'])expect(extractionSchema.safeParse({sequenceFrom:'2',sequenceTo}).success).toBe(false);
 expect(extractionSchema.parse({sequenceFrom:'2',sequenceTo:'9007199254740993'}).sequenceTo).toBe('9007199254740993');
});

const url=process.env.TEST_PHASE8_DATABASE_URL;
it.skipIf(!url)('exporta historia global y segmentos con firma, permisos y correcciones posteriores',async()=>{
 const owner=new Pool({connectionString:url});
 const pool=new Pool({connectionString:url,options:'-c role=checador_runtime'});
 const folder=await mkdtemp(join(tmpdir(),'phase8-'));
 const path=join(folder,'private.pem'),pub=join(folder,'public.pem');
 await generateSigningKeyFiles(path,pub);
 const key=await loadSigningKey(path);
 try{
  expect((await owner.query<{name:string}>('select current_database() name')).rows[0]?.name).toMatch(/_test$/);
  await migrate(drizzle(owner),{migrationsFolder:'./drizzle'});
  await new SigningKeyService(owner).initialize(key,'America/Mexico_City');
  const provider={getMaterial:()=>Promise.resolve(key)};
  const events=new IntegrityEventService(pool,provider);
  const actor=randomUUID();
  await pool.query("insert into users(id,username,display_name,password_hash) values($1,'fixture','Fixture','secret-marker')",[actor]);
  await pool.query("insert into user_roles values($1,'ADMIN')",[actor]);
  const employees=new EmployeeService(pool,events);
  const employeeId=(await employees.create(actor,{employeeNumber:'A1',fullName:'Ana'})).id;
  await employees.create(actor,{employeeNumber:'B2',fullName:'Beto'});
  const workDate='2025-02-01';
  await new CorrectionService(pool,events).intervene(actor,'JUSTIFY',{employeeId,workDate,reason:'Documento posterior',scope:'DAY',expectedRevision:0});
  const environment=parseEnvironment({NODE_ENV:'test',DATABASE_URL:url,SESSION_SECRET:randomUUID(),SIGNING_PRIVATE_KEY_PATH:path});
  const app=createApp({environment,pool,logger:createLogger('silent'),integrityEvents:events});
  async function session(role:Role){
   const password=randomUUID()+'Aa1!';
   const {username}=await new UserService(pool).create(actor,{username:'test_'+role.toLowerCase(),displayName:role,roles:[role],temporaryPassword:password});
   const agent=request.agent(app);
   const token=csrfResponseSchema.parse((await agent.get('/api/auth/csrf')).body).csrfToken;
   const login=await agent.post('/api/auth/login').set('x-csrf-token',token).send({username,password});
   const changed=await agent.post('/api/auth/change-password').set('x-csrf-token',authenticatedSessionSchema.parse(login.body).csrfToken).send({currentPassword:password,newPassword:randomUUID()+'Aa1!'});
   return {agent,userId:authenticatedSessionSchema.parse(changed.body).user.id,csrf:authenticatedSessionSchema.parse(changed.body).csrfToken};
  }
  const route='/api/evidence/exports';
  for(const role of ['ADMIN','EMPLOYEE'] as const){
   const {agent,csrf}=await session(role);
   await agent.post(route).set('x-csrf-token',csrf).send({}).expect(403);
   await agent.get('/api/evidence/events').expect(403);
  }
  const {agent,csrf,userId}=await session('AUDITOR');
  for(const name of ['events','public-keys','checkpoints'])await agent.get('/api/evidence/'+name).query({pageSize:1}).expect(200);
  await agent.post(route).send({}).expect(403);
  const original=async()=> (await pool.query<Record<string,unknown>>('select * from integrity_events order by sequence')).rows;
  const before=await original();
  const full=await generateEvidence(pool,provider,userId,{});
  const archive=await JSZip.loadAsync(full.buffer);
  const read=async(zip:JSZip,name:string):Promise<unknown>=>JSON.parse(await zip.file(name)!.async('string')) as unknown;
  const all=signedRecordSchema.array().parse(await read(archive,'evidencia/events.json'));
  expect(all).toHaveLength(before.length);
  expect(all.map(e=>e.sequence)).toEqual(['1','2','3']);
  for(const [index,event] of all.entries()){
   expect(JSON.parse(event.canonicalPayload)).toMatchObject({previousHash:all[index-1]?.hash??'0'.repeat(64)});
  }
  const report={employeeId,from:workDate,to:workDate};
  const response=await agent.post(route).set('x-csrf-token',csrf).send({sequenceFrom:'1',sequenceTo:'2',report}).buffer(true)
   .parse((res,done)=>{const chunks:Buffer[]=[];res.on('data',(b:Buffer)=>chunks.push(b));res.on('end',()=>done(null,Buffer.concat(chunks)));}).expect(200);
  const bytes=response.body as Buffer;
  const zip=await JSZip.loadAsync(bytes);
  expect(await read(zip,'evidencia/events.json')).toEqual(all.slice(0,2));
  expect(await read(zip,'evidencia/corrections.json')).toMatchObject([{includedInSegment:false,sequence:'3'}]);
  expect(await read(zip,'reportes/attendance.json')).toMatchObject([{employeeId,workDate,hasInterventions:true}]);
  expect(await read(zip,'evidencia/configurations.json')).toHaveLength(2);
  expect(await read(zip,'evidencia/public_keys.json')).toMatchObject([{publicKey:key.publicKeyPem}]);
  const {signature,...payload}=z.object({signature:z.string(),files:z.record(z.string(),z.string())}).passthrough().parse(await read(zip,'manifest.json'));
  const canonical=canonicalizeJson(payload);
  expect(verifyHashSignature(canonical,sha256(Buffer.from(canonical)),signature,key.publicKey)).toBe(true);
  expect(payload).toMatchObject({formatVersion:'2'});
  for(const path of ['reportes/meals.json','reportes/overtime.json']){
   expect(JSON.stringify(await read(zip,path))).not.toMatch(/hourlyRate|grandTotal|nonce/);
  }
  expect(Object.keys(payload.files)).toHaveLength(Object.keys(zip.files).length-1);
  for(const [name,hash] of Object.entries(payload.files)){
   const file=await zip.file(name)!.async('nodebuffer');
   expect(sha256(file)).toBe(hash);
   for(const marker of ['PRIVATE KEY','secret-marker',csrf,environment.SESSION_SECRET])expect(file.includes(marker)).toBe(false);
  }
  await agent.post(route).set('x-csrf-token',csrf).send({sequenceFrom:'1',sequenceTo:'99'}).expect(400);
  const history=await agent.get(route).expect(200);
  expect(history.body).toMatchObject({items:[{status:'FAILED'},{status:'GENERATED',packageHash:sha256(bytes)},{status:'GENERATED'}]});
  expect(await original()).toEqual(before);
 }finally{
  await pool.end();await owner.end();await unlink(path);await unlink(pub);await rmdir(folder);
 }
},30000);
