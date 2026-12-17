import type {Pool, PoolClient} from 'pg';
import {evidenceQuerySchema, evidencePageSchema, publicKeyPageSchema, extractionPageSchema, paginationQuerySchema} from '@checador/contracts';

export const eventsSql = `select sequence::text,canonical_payload as "canonicalPayload",event_hash as hash,
 signature,key_id as "keyId" from integrity_events where sequence between coalesce($1::bigint,1) and coalesce($2::bigint,9223372036854775807) order by integrity_events.sequence`;
export const checkpointsSql = `select sequence::text,canonical_payload as "canonicalPayload",checkpoint_hash as hash,
 signature,key_id as "keyId" from checkpoints where sequence between coalesce($1::bigint,1) and coalesce($2::bigint,9223372036854775807) order by checkpoints.sequence`;
export const keysSql = `select key_id as "keyId",public_key as "publicKey",fingerprint,
 to_char(valid_from at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "validFrom",
 (select json_agg(json_build_object('sequence',sequence::text,'action',action,'reason',reason,
 'recordedAt',to_char(recorded_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by sequence)
 from signing_key_lifecycle_events l where l.key_id=k.key_id) lifecycle
 from signing_keys k order by valid_from,key_id`;
const exportsSql = `select id,auditor_id as "auditorId",filters,scope,package_hash as "packageHash",status,
 to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
 from audit_exports order by created_at desc,id`;
export const resources = {
 events:[eventsSql,evidencePageSchema], checkpoints:[checkpointsSql,evidencePageSchema],
 'public-keys':[keysSql,publicKeyPageSchema], exports:[exportsSql,extractionPageSchema]
} as const;

export async function page(pool:Pool,resource:keyof typeof resources,input:unknown){
 const [sql,schema]=resources[resource];
 const bounds=resource==='events'||resource==='checkpoints'?evidenceQuerySchema.parse(input):null;
 const {page,pageSize}=bounds??paginationQuerySchema.strict().parse(input);
 const args= bounds?[bounds.sequenceFrom,bounds.sequenceTo]:[];
 const result=await pool.query<{items:unknown;total:number}>(`with records as materialized (${sql})
 select (select count(*)::int from records) total,
 (select json_agg(r) from (select * from records limit $${args.length+1} offset $${args.length+2}) r) items`,
 [...args,pageSize,(page-1)*pageSize]);
 // bigint must stay decimal text even when aggregated into JSON.
 return schema.parse({page,pageSize,total:result.rows[0]?.total,items:result.rows[0]?.items??[]});
}

const tables=['employee_overtime_authorization_versions','employee_status_versions','employee_phone_versions','employee_schedule_assignments',
 'schedule_versions','zone_versions','employee_zone_assignment_events','settings_versions','whatsapp_settings_versions'];

export async function configurations(db:PoolClient,from:string,to:string){
 const sql=tables.map(table=>`select '${table}' as kind,v.id,v.canonical_content as "canonicalContent",
 v.content_hash as hash,v.event_id as "eventId",e.sequence::text as "eventSequence",
 e.sequence not between $1 and $2 as "outsideSegment" from ${table} v join integrity_events e using(event_id)`).join(' union all ');
 return (await db.query<Record<string,unknown>>(sql+' order by kind,id',[from,to])).rows;
}
