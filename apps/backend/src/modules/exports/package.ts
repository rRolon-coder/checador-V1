import {randomUUID} from 'node:crypto';
import {Temporal} from '@js-temporal/polyfill';
import JSZip from 'jszip';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {signedRecordSchema,publicKeyRecordSchema,type Extraction,type ReportRow,type ReportFilters} from '@checador/contracts';
import {ApiError} from '../../shared/errors.js';
import {canonicalizeValidated} from '../integrity/canonical.js';
import {sha256,signHash,type FileSigningKeyProvider} from '../integrity/crypto.js';
import {assertActiveSigningKey} from '../integrity/key-service.js';
import {CRYPTO_PROTOCOL_VERSION} from '../integrity/protocol.js';
import {ReportService} from '../reports/report-service.js';
import {createExcelReport,createPdfReport} from '../reports/report-export.js';
import {eventsSql,keysSql,checkpointsSql,configurations} from './queries.js';
import {technicalPdf,specification,dictionary} from './documentation.js';

async function readSnapshot(db:PoolClient,input:Extraction){
 const head=(await db.query<{installationId:string;timezone:string;sequence:string;hash:string;today:string;first:string|null;at:Date}>(`
 select i.id "installationId",timezone,last_sequence::text sequence,last_hash hash,
 (transaction_timestamp() at time zone timezone)::date::text today,transaction_timestamp() as "at",
 (select min(d)::text from (select work_date d from attendance_days union all
 select work_date from attendance_effective_projections union all select effective_from_date from employee_schedule_assignments) dates) first
 from installation i join chain_head h on h.installation_id=i.id`)).rows[0];
 if(!head)throw new ApiError(409,'INTEGRITY_NOT_INITIALIZED','Falta inicializar la instalación.');
 const from=input.sequenceFrom??'1',to=input.sequenceTo??head.sequence;
 if(BigInt(to)>BigInt(head.sequence))throw new ApiError(400,'INVALID_SEGMENT','El segmento excede la cadena disponible.');
 const events=signedRecordSchema.array().parse((await db.query(eventsSql,[from,to])).rows);
 if(BigInt(events.length)!==BigInt(to)-BigInt(from)+1n)throw new ApiError(409,'SEGMENT_UNAVAILABLE','No se puede obtener el segmento completo.');
 const report:ReportFilters=input.report??{from:head.first && head.first<head.today?head.first:head.today,to:head.today,view:'EFFECTIVE'};
 const service=new ReportService(db,head.at);
 const rows:ReportRow[]=[];const meals:ReportRow[]=[];const overtime:ReportRow[]=[];
 let date=Temporal.PlainDate.from(report.from);
 while(date.toString()<=report.to){
  const end=date.add({days:365}).toString();
  rows.push(...(await service.reportRows('ATTENDANCE',{...report,from:date.toString(),to:end>report.to?report.to:end})).rows);
  for(const view of ['ORIGINAL','EFFECTIVE'] as const){
   const q={...report,view,from:date.toString(),to:end>report.to?report.to:end};
   meals.push(...(await service.reportRows('MEALS',q)).rows.map(row=>({...row,view})));
   overtime.push(...(await service.reportRows('OVERTIME',q)).rows.map(row=>({...row,view})));
  }
  if(end>=report.to)break;
  date=date.add({days:366});
 }
 const corrections=(await db.query<{sequence:string;includedInSegment:boolean}>(`
 select e.sequence::text,e.event_id "eventId",i.work_date::text "workDate",i.employee_id "employeeId",
 i.recorded_at "recordedAt",i.action,e.sequence between $1 and $2 "includedInSegment"
 from attendance_interventions i join integrity_events e using(event_id)
 where (i.work_date between $3 and $4 and ($5::uuid is null or i.employee_id=$5))
 or e.sequence between $1 and $2 order by e.sequence`,[from,to,report.from,report.to,report.employeeId])).rows;
 const dependencies=signedRecordSchema.array().parse((await db.query(`
 select e.sequence::text,e.canonical_payload "canonicalPayload",e.event_hash hash,e.signature,e.key_id "keyId"
 from integrity_events e where e.sequence not between $1 and $2 and (
 e.event_type not like 'ATTENDANCE_%' and e.event_type not in ('SESSION_AUTO_CLOSED','OVERTIME_AUTO_CLOSED')
 or (e.employee_id,coalesce((e.canonical_payload::jsonb->'data'->>'workDate')::date,(e.effective_at at time zone $3)::date)) in (
 select employee_id,work_date from attendance_days where work_date between $4 and $5 and ($6::uuid is null or employee_id=$6)
 union select employee_id,work_date from attendance_interventions where work_date between $4 and $5 and ($6::uuid is null or employee_id=$6)
 union select employee_id,coalesce((canonical_payload::jsonb->'data'->>'workDate')::date,(effective_at at time zone $3)::date)
 from integrity_events where sequence between $1 and $2 and (event_type like 'ATTENDANCE_%' or event_type in ('SESSION_AUTO_CLOSED','OVERTIME_AUTO_CLOSED'))
 )) order by e.sequence`,[from,to,head.timezone,report.from,report.to,report.employeeId])).rows);
 const scope={
  sequenceFrom:events.at(0)?.sequence??null,sequenceTo:events.at(-1)?.sequence??null,eventCount:String(events.length),
  previousHash:events.length?(JSON.parse(events[0]!.canonicalPayload) as {previousHash:string}).previousHash:null,
  lastHash:events.at(-1)?.hash??null,head:{sequence:head.sequence,hash:head.hash},
  report,reportRows:rows.length,dependencyEvents:dependencies.length,
  warning:'Cadena global y configuraciones de toda la instalación. Puede incluir terceros aun con filtro de trabajador. Sin report se incluye todo el historial administrativo hasta hoy.',
  corrections:'Hasta el snapshot, incluidas posteriores al periodo en EFFECTIVE. ORIGINAL excluye sus efectos. Ver corrections.json.',
 };
 return {head,scope,events,dependencies,corrections,rows,meals,overtime,
  keys:publicKeyRecordSchema.array().parse((await db.query(keysSql)).rows),
  checkpoints:signedRecordSchema.array().parse((await db.query(checkpointsSql,[null,null])).rows),
  versions:await configurations(db,from,to)};
}

export async function generateEvidence(pool:Pool,provider:Pick<FileSigningKeyProvider,'getMaterial'>,auditorId:string,filters:Extraction){
 const id=randomUUID();
 let snapshot:Awaited<ReturnType<typeof readSnapshot>>|undefined;
 const log=async(hash:string|null)=>{
  const scope=snapshot?.scope;
  await pool.query(`insert into audit_exports(id,auditor_id,created_at,filters,scope,sequence_from,sequence_to,event_count,package_hash,status)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,auditorId,new Date(),filters,scope??{},scope?.sequenceFrom,scope?.sequenceTo,scope?.eventCount,hash,hash?'GENERATED':'FAILED']);
 };
 try{
  const db=await pool.connect();
  try{
   await db.query('begin isolation level repeatable read read only');
   snapshot=await readSnapshot(db,filters);
   await db.query('commit');
  }catch(error){await db.query('rollback');throw error;}finally{db.release();}
  const {head,scope,rows}=snapshot;
  const zip=new JSZip();
  const files:Record<string,string>={};
  function add(path:string,value:unknown){
   const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));
   files[path]=sha256(bytes);
   zip.file(path,bytes,{createFolders:false});
  }
  add('evidencia/events.json',snapshot.events);
  add('evidencia/dependencies.json',snapshot.dependencies);
  add('evidencia/configurations.json',snapshot.versions);
  add('evidencia/public_keys.json',snapshot.keys);
  add('evidencia/checkpoints.json',snapshot.checkpoints);
  add('evidencia/corrections.json',snapshot.corrections);
  add('reportes/attendance.json',rows);add('reportes/meals.json',snapshot.meals);add('reportes/overtime.json',snapshot.overtime);
  const at=head.at.toISOString();
  add('reportes/registros_asistencia.xlsx',await createExcelReport('ATTENDANCE',scope.report,rows,at));
  add('reportes/registros_asistencia.pdf',await createPdfReport('ATTENDANCE',scope.report,rows,at));
  add('documentacion/especificacion_criptografica.pdf',await technicalPdf('Especificación criptográfica',specification));
  add('documentacion/diccionario_de_datos.pdf',await technicalPdf('Diccionario de datos',dictionary));
  const material=await provider.getMaterial();
  const signer=await pool.connect();
  try{
   await signer.query('begin');
   await signer.query('select installation_id from chain_head for update');
   const now=new Date();
   await assertActiveSigningKey(signer,material,now);
   if(!snapshot.keys.some(k=>k.keyId===material.keyId))throw new ApiError(409,'KEY_CHANGED','Vuelve a generar el paquete.');
   const payload={payloadType:'EVIDENCE_MANIFEST_V1',formatVersion:'2',protocolVersion:CRYPTO_PROTOCOL_VERSION,
    id,installationId:head.installationId,auditorId,timezone:head.timezone,snapshotAt:at,generatedAt:now.toISOString(),
    filters,scope,files,keyId:material.keyId};
   const signature=signHash(sha256(Buffer.from(canonicalizeValidated(z.json(),payload))),material.privateKey);
   zip.file('manifest.json',JSON.stringify({...payload,signature}));
   await signer.query('commit');
  }catch(error){await signer.query('rollback');throw error;}finally{signer.release();}
  const buffer=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  await log(sha256(buffer));
  return {id,buffer};
 }catch(error){
  await log(null);
  if(error instanceof ApiError)throw error;
  throw new ApiError(500,'EXPORT_FAILED','No se pudo generar el paquete de evidencia.');
 }
}
