import { randomUUID } from 'node:crypto';

import { z } from 'zod';

export type IncomingMessageType='TEXT'|'BUTTON'|'LOCATION'|'UNKNOWN';
export interface NormalizedWhatsAppMessage{id:string;from:string;timestamp:Date;type:IncomingMessageType;text?:string;buttonId?:string;latitude?:number;longitude?:number;}
export interface NormalizedWhatsAppStatus{messageId:string;status:string;timestamp:Date;errorCode?:string;}
export interface NormalizedWhatsAppWebhook{messages:NormalizedWhatsAppMessage[];statuses:NormalizedWhatsAppStatus[];}
export interface WhatsAppButton{id:string;title:string;}
export interface WhatsAppSendResult{messageId:string;}

export interface WhatsAppProvider{
  sendText(to:string,text:string):Promise<WhatsAppSendResult>;
  sendButtons(to:string,body:string,buttons:WhatsAppButton[]):Promise<WhatsAppSendResult>;
  requestLocation(to:string,text:string):Promise<WhatsAppSendResult>;
  normalizeWebhook(payload:unknown):NormalizedWhatsAppWebhook;
}

const webhookSchema=z.object({object:z.string().optional(),entry:z.array(z.object({changes:z.array(z.object({field:z.string().optional(),value:z.object({messages:z.array(z.unknown()).optional(),statuses:z.array(z.unknown()).optional()}).loose()}).loose()).optional()}).loose()).optional()}).loose();
const messageSchema=z.object({id:z.string().min(1),from:z.string().regex(/^[1-9][0-9]{7,14}$/),timestamp:z.string().regex(/^[0-9]+$/),type:z.string(),text:z.object({body:z.string()}).optional(),interactive:z.object({button_reply:z.object({id:z.string(),title:z.string().optional()}).optional()}).loose().optional(),button:z.object({payload:z.string(),text:z.string().optional()}).optional(),location:z.object({latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180)}).loose().optional()}).loose();
const statusSchema=z.object({id:z.string().min(1),status:z.string().min(1),timestamp:z.string().regex(/^[0-9]+$/),errors:z.array(z.object({code:z.union([z.string(),z.number()])}).loose()).optional()}).loose();

export function normalizeMetaWebhook(payload:unknown):NormalizedWhatsAppWebhook{
  const parsed=webhookSchema.parse(payload);const messages:NormalizedWhatsAppMessage[]=[];const statuses:NormalizedWhatsAppStatus[]=[];
  for(const entry of parsed.entry??[])for(const change of entry.changes??[]){for(const candidate of change.value.messages??[]){const result=messageSchema.safeParse(candidate);if(!result.success)continue;const message=result.data;const base={id:message.id,from:`+${message.from}`,timestamp:new Date(Number(message.timestamp)*1_000)};if(message.type==='text'&&message.text)messages.push({...base,type:'TEXT',text:message.text.body});else if(message.type==='interactive'&&message.interactive?.button_reply)messages.push({...base,type:'BUTTON',buttonId:message.interactive.button_reply.id});else if(message.type==='button'&&message.button)messages.push({...base,type:'BUTTON',buttonId:message.button.payload});else if(message.type==='location'&&message.location)messages.push({...base,type:'LOCATION',latitude:message.location.latitude,longitude:message.location.longitude});else messages.push({...base,type:'UNKNOWN'});}
    for(const candidate of change.value.statuses??[]){const result=statusSchema.safeParse(candidate);if(!result.success)continue;const error=result.data.errors?.[0];statuses.push({messageId:result.data.id,status:result.data.status,timestamp:new Date(Number(result.data.timestamp)*1_000),...(error===undefined?{}:{errorCode:String(error.code)})});}}
  return{messages,statuses};
}

export type FakeSentMessage={messageId:string;to:string;type:'TEXT'|'BUTTONS'|'LOCATION_REQUEST';payload:Record<string,unknown>};
export class FakeWhatsAppProvider implements WhatsAppProvider{
  private readonly sent:FakeSentMessage[]=[];private failuresRemaining=0;
  failNext(count=1){this.failuresRemaining=count;}
  getSentMessages(){return [...this.sent];}
  private send(to:string,type:FakeSentMessage['type'],payload:Record<string,unknown>):Promise<WhatsAppSendResult>{if(this.failuresRemaining>0){this.failuresRemaining-=1;return Promise.reject(new Error('FAKE_WHATSAPP_SEND_FAILED'));}const messageId=`fake:${randomUUID()}`;this.sent.push({messageId,to,type,payload});return Promise.resolve({messageId});}
  sendText(to:string,text:string){return this.send(to,'TEXT',{text});}
  sendButtons(to:string,body:string,buttons:WhatsAppButton[]){return this.send(to,'BUTTONS',{body,buttons});}
  requestLocation(to:string,text:string){return this.send(to,'LOCATION_REQUEST',{text});}
  normalizeWebhook(payload:unknown){return normalizeMetaWebhook(payload);}
}

const metaResponseSchema=z.object({messages:z.array(z.object({id:z.string().min(1)})).min(1)}).loose();
const metaErrorResponseSchema=z.object({error:z.object({code:z.number().int().optional(),error_subcode:z.number().int().optional()}).loose()}).loose();
export class MetaWhatsAppProvider implements WhatsAppProvider{
  constructor(private readonly graphVersion:string,private readonly phoneNumberId:string,private readonly accessToken:string){}
  private async send(payload:Record<string,unknown>):Promise<WhatsAppSendResult>{const response=await fetch(`https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/messages`,{method:'POST',headers:{authorization:`Bearer ${this.accessToken}`,'content-type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',...payload})});if(!response.ok){let providerCode:string|undefined;try{const parsed=metaErrorResponseSchema.safeParse(await response.json());if(parsed.success){const code=parsed.data.error.code;const subcode=parsed.data.error.error_subcode;providerCode=`_CODE_${code??'UNKNOWN'}${subcode===undefined?'':`_SUBCODE_${subcode}`}`;}}catch{providerCode=undefined;}throw new Error(`META_WHATSAPP_HTTP_${response.status}${providerCode??''}`);}const parsed=metaResponseSchema.parse(await response.json());return{messageId:parsed.messages[0]!.id};}
  sendText(to:string,text:string){return this.send({to:to.replace(/^\+/,''),type:'text',text:{preview_url:false,body:text}});}
  sendButtons(to:string,body:string,buttons:WhatsAppButton[]){if(buttons.length<1||buttons.length>3)throw new Error('WhatsApp reply buttons require between one and three options');return this.send({to:to.replace(/^\+/,''),type:'interactive',interactive:{type:'button',body:{text:body},action:{buttons:buttons.map(button=>({type:'reply',reply:{id:button.id,title:button.title}}))}}});}
  requestLocation(to:string,text:string){return this.send({to:to.replace(/^\+/,''),type:'interactive',interactive:{type:'location_request_message',body:{text},action:{name:'send_location'}}});}
  normalizeWebhook(payload:unknown){return normalizeMetaWebhook(payload);}
}
