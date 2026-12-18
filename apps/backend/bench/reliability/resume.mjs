// Executed via node -e inside the isolated recovery network.
import assert from 'node:assert/strict';
import process from 'node:process';
import {readFileSync} from 'node:fs';
import {createPrivateKey} from 'node:crypto';
import {Pool} from 'pg';
import {materialFromPrivateKey} from './dist/modules/integrity/crypto.js';
import {IntegrityEventService} from './dist/modules/integrity/event-service.js';
import {CheckpointService} from './dist/modules/integrity/checkpoint-service.js';
import {generateEvidence} from './dist/modules/exports/package.js';
const [hash,sequence,auditor]=process.argv.slice(1);
const db=new Pool({host:'127.0.0.1',database:'checador',user:'postgres',options:'-c role=checador_runtime'});
try{
 const material=materialFromPrivateKey(createPrivateKey(readFileSync(0)));
 const provider={getMaterial:async()=>material};
 const head=(await db.query('select * from chain_head')).rows[0];
 assert.equal(head.last_hash,hash);
 assert.equal(head.last_sequence,sequence);
 const {event}=await new IntegrityEventService(db,provider).append({eventType:'RESTORE_TEST',actor:{type:'SYSTEM',userId:null},source:'SYSTEM',data:{}});
 assert.equal(event.payload.previousHash,hash);
 assert.equal(BigInt(event.payload.sequence),BigInt(sequence)+1n);
 const cp=await new CheckpointService(db,provider).create('2026-01-02');
 assert.equal(cp.payload.lastEventHash,event.eventHash);
 const zip=await generateEvidence(db,provider,auditor,{report:{from:'2030-04-08',to:'2030-04-09',view:'EFFECTIVE'}});
 assert.equal(zip.buffer.toString('ascii',0,2),'PK');
}finally{await db.end()}
