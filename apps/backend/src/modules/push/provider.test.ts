import {expect,it} from 'vitest';
import {generateVAPIDKeys} from 'web-push';
import {randomBytes} from 'node:crypto';
import {validateTarget} from './provider.js';
import {parseEnvironment} from '../../config/env.js';

it('restringe destinos y claves sin enviar solicitudes',()=>{
 const target={p256dh:generateVAPIDKeys().publicKey,auth:randomBytes(16).toString('base64url'),endpoint:'https://web.push.apple.com/example'};
 validateTarget(target);
 for(const endpoint of ['http://web.push.apple.com','https://127.0.0.1','https://web.push.apple.com.example.org','https://user@fcm.googleapis.com/'])expect(()=>validateTarget({...target,endpoint})).toThrow();
 expect(()=>validateTarget({...target,p256dh:'invalid'})).toThrow();
});
it('rechaza activar el proveedor real sin credenciales',()=>{
 expect(()=>parseEnvironment({DATABASE_URL:'postgresql://localhost/test',SESSION_SECRET:'a'.repeat(40),PUSH_ENABLED:'true',PUSH_PROVIDER:'web'})).toThrow();
});