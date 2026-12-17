import {expect,it} from 'vitest';
import {pushInputSchema,pushMessageSchema} from './push.js';
it('valida una suscripción sin permitir identificar a otro usuario',()=>{
 const data={endpoint:'https://web.push.apple.com/test',expirationTime:null,keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}};
 expect(pushInputSchema.safeParse(data).success).toBe(true);
 expect(pushInputSchema.safeParse({...data,userId:'otro'}).success).toBe(false);
});
it('solo admite la ruta interna de asistencia',()=>{
 const data={version:1,type:'TEST',title:'Prueba',body:'Aviso',tag:'test',url:'/attendance',expiresAt:new Date().toISOString()};
 pushMessageSchema.parse(data);
 expect(pushMessageSchema.safeParse({...data,url:'https://example.org'}).success).toBe(false);
});