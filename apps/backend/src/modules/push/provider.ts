import {createECDH,ECDH} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sendNotification} from 'web-push';
import type {PushMessage} from '@checador/contracts';
import type {Environment} from '../../config/env.js';
import {ApiError} from '../../shared/errors.js';

export type Target={endpoint:string;p256dh:string;auth:string};
export function validateTarget(t:Target){
 const u=new URL(t.endpoint);
 const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns2-pn1p.notify.windows.com'];
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!allowed.includes(u.hostname))
   throw new ApiError(400,'PUSH_ENDPOINT_INVALID','Destino push no admitido.');
 try{
   const key=Buffer.from(t.p256dh,'base64url');
   if(key.length!==65||key[0]!==4||Buffer.from(t.auth,'base64url').length!==16)throw Error();
   ECDH.convertKey(key,'prime256v1');
 }catch{throw new ApiError(400,'PUSH_KEYS_INVALID','Suscripción inválida.')}
}
export interface PushProvider{send(target:Target,message:PushMessage,ttl:number):Promise<void>}
export class FakePushProvider implements PushProvider{
 readonly messages:PushMessage[]=[];
 send(_target:Target,message:PushMessage){this.messages.push(message);if(this.messages.length>100)this.messages.shift();return Promise.resolve()}
}
export function provider(env:Environment):PushProvider{
 if(!env.PUSH_ENABLED||env.PUSH_PROVIDER!=='web')return new FakePushProvider();
 const privateKey=readFileSync(env.PUSH_VAPID_PRIVATE_KEY_PATH!,'utf8').trim();
 const ecdh=createECDH('prime256v1');ecdh.setPrivateKey(Buffer.from(privateKey,'base64url'));
 const publicKey=ecdh.getPublicKey().toString('base64url');
 if(publicKey!==env.PUSH_VAPID_PUBLIC_KEY)throw Error('Par VAPID incompatible');
 return {async send(t,message,ttl){
  validateTarget(t);
  await sendNotification({endpoint:t.endpoint,keys:{auth:t.auth,p256dh:t.p256dh}},JSON.stringify(message),{
   TTL:ttl,timeout:env.PUSH_REQUEST_TIMEOUT_MS??10000,vapidDetails:{subject:env.PUSH_VAPID_SUBJECT!,publicKey,privateKey}
  });
 }};
}
