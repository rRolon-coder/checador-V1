import express,{Router} from 'express';
import { z } from 'zod';

import type { Environment } from '../../config/env.js';
import { ApiError } from '../../shared/errors.js';
import type { WhatsAppProvider } from './whatsapp-provider.js';
import { verifyWebhookSignature,verifyWebhookToken } from './webhook-service.js';
import type { WhatsAppWebhookService } from './webhook-service.js';

const verificationSchema=z.object({'hub.mode':z.string().optional(),'hub.challenge':z.string().min(1).optional(),'hub.verify_token':z.string().optional()});
export function createWhatsAppWebhookRouter(environment:Environment,provider:WhatsAppProvider,webhooks:WhatsAppWebhookService){const router=Router();
  router.get('/',(request,response,next)=>{try{const query=verificationSchema.parse(request.query);if(query['hub.mode']!=='subscribe'||query['hub.challenge']===undefined||!verifyWebhookToken(query['hub.verify_token'],environment.WHATSAPP_WEBHOOK_VERIFY_TOKEN))throw new ApiError(403,'WHATSAPP_WEBHOOK_VERIFICATION_FAILED','No fue posible verificar el webhook.');response.type('text/plain').send(query['hub.challenge']);}catch(error){next(error);}});
  router.post('/',express.raw({type:'application/json',limit:'1mb'}),async(request,response,next)=>{try{if(!Buffer.isBuffer(request.body))throw new ApiError(400,'WHATSAPP_WEBHOOK_BODY_INVALID','El cuerpo del webhook no es válido.');const signature=typeof request.headers['x-hub-signature-256']==='string'?request.headers['x-hub-signature-256']:undefined;if(!verifyWebhookSignature(request.body,signature,environment.WHATSAPP_APP_SECRET))throw new ApiError(401,'WHATSAPP_WEBHOOK_SIGNATURE_INVALID','La firma del webhook no es válida.');let payload:unknown;try{payload=JSON.parse(request.body.toString('utf8'));}catch{throw new ApiError(400,'WHATSAPP_WEBHOOK_BODY_INVALID','El cuerpo del webhook no es JSON válido.');}const result=await webhooks.ingest(provider.normalizeWebhook(payload));response.status(200).json({received:true,...result});}catch(error){next(error);}});
  return router;}
