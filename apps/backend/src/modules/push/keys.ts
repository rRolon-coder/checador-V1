import 'dotenv/config';
import {writeFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {generateVAPIDKeys} from 'web-push';
const path=process.env.PUSH_VAPID_PRIVATE_KEY_PATH;
if(!path||!isAbsolute(path))throw Error('Configura una ruta absoluta externa para PUSH_VAPID_PRIVATE_KEY_PATH');
const keys=generateVAPIDKeys();
writeFileSync(path,keys.privateKey,{flag:'wx',mode:0o600});
process.stdout.write('PUSH_VAPID_PUBLIC_KEY='+keys.publicKey+'\n'+path+'\n');
