import {pushConfigSchema,pushDeviceSchema,pushInputSchema,pushListSchema,pushMessageSchema} from '@checador/contracts';
import {z} from 'zod';
const json=(schema:z.ZodType)=>({'application/json':{schema:z.toJSONSchema(schema)}});
const auth={tags:['Push'],security:[{cookieAuth:[]}]};
const csrf={in:'header',name:'X-CSRF-Token',required:true,schema:{type:'string'}};
const id={in:'path',name:'id',required:true,schema:{type:'string',format:'uuid'}};
const error={description:'Error de solicitud o acceso',content:{'application/json':{schema:{$ref:'#/components/schemas/ApiError'}}}};
const errors={400:error,401:error,403:error,404:error,409:error,429:error};
export const pushPaths={
 '/api/push/config':{get:{...auth,summary:'EMPLOYEE vinculado · disponibilidad y VAPID',responses:{200:{description:'Configuración',content:json(pushConfigSchema)},...errors}}},
 '/api/push/subscriptions':{
 get:{...auth,summary:'Navegadores propios',responses:{200:{description:'Suscripciones',content:json(pushListSchema)},...errors}},
 post:{...auth,summary:'Activar o renovar en el navegador actual',parameters:[csrf],requestBody:{required:true,content:json(pushInputSchema)},responses:{201:{description:'Dispositivo',content:json(pushDeviceSchema)},...errors}}},
 '/api/push/subscriptions/{id}':{delete:{...auth,summary:'Revocar dispositivo propio',parameters:[id,csrf],responses:{204:{description:'Revocada'},...errors}}},
 '/api/push/subscriptions/{id}/test':{post:{...auth,summary:'Probar aviso propio una vez por minuto',parameters:[id,csrf],responses:{202:{description:'En cola'},...errors}}}
};
export const pushMessage=z.toJSONSchema(pushMessageSchema);
