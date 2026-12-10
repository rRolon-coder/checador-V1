import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { Pool } from 'pg';

import type { NormalizedWhatsAppWebhook } from './whatsapp-provider.js';

function constantTimeTextEqual(left:string,right:string){return timingSafeEqual(createHash('sha256').update(left).digest(),createHash('sha256').update(right).digest());}

export function verifyWebhookSignature(rawBody:Buffer,signatureHeader:string|undefined,appSecret:string|undefined):boolean{
  if(!signatureHeader?.startsWith('sha256=')||appSecret===undefined)return false;const received=signatureHeader.slice(7);if(!/^[0-9a-f]{64}$/.test(received))return false;const expected=createHmac('sha256',appSecret).update(rawBody).digest('hex');return timingSafeEqual(Buffer.from(received,'hex'),Buffer.from(expected,'hex'));
}
export function verifyWebhookToken(received:string|undefined,expected:string|undefined){return received!==undefined&&expected!==undefined&&constantTimeTextEqual(received,expected);}

export class WhatsAppWebhookService{
  constructor(private readonly pool:Pool){}
  async ingest(webhook:NormalizedWhatsAppWebhook){const client=await this.pool.connect();let inserted=0;try{await client.query('begin');for(const message of webhook.messages){const payload={...(message.text===undefined?{}:{text:message.text}),...(message.buttonId===undefined?{}:{buttonId:message.buttonId}),...(message.latitude===undefined?{}:{latitude:message.latitude,longitude:message.longitude})};const result=await client.query<{message_id:string}>(`insert into whatsapp_inbox(message_id,sender_phone,message_at,received_at,message_type,normalized_payload)values($1,$2,$3,clock_timestamp(),$4,$5::jsonb)on conflict(message_id)do nothing returning message_id`,[message.id,message.from,message.timestamp,message.type,JSON.stringify(payload)]);if(result.rows[0]){inserted+=1;await client.query(`insert into jobs(kind,logical_key,payload,run_at)values('WHATSAPP_INBOX',$1,$2::jsonb,now())on conflict(logical_key)do nothing`,[`whatsapp-inbox:${message.id}`,JSON.stringify({messageId:message.id})]);}}
      for(const status of webhook.statuses)await client.query(`update whatsapp_outbox set delivery_status=$2,delivery_updated_at=$3,provider_error_code=$4,updated_at=now() where provider_message_id=$1 and(delivery_updated_at is null or delivery_updated_at<=$3)`,[status.messageId,status.status,status.timestamp,status.errorCode??null]);await client.query('commit');return{inserted,duplicates:webhook.messages.length-inserted,statuses:webhook.statuses.length};}catch(error){await client.query('rollback');throw error;}finally{client.release();}}
}
