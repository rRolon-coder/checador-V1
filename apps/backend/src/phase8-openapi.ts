import {z} from 'zod';
import {extractionExample,extractionSchema} from '@checador/contracts';
import {resources} from './modules/exports/queries.js';

const errors=Object.fromEntries([400,401,403,409,500,503].map(code=>[code,{
 description:'Solicitud inválida, acceso denegado o generación no disponible',
 content:{'application/json':{schema:{$ref:'#/components/schemas/ApiError'}}}
}]));
const read=([name,[,schema]]:[string,typeof resources[keyof typeof resources]])=>({
 summary:'AUDITOR · '+name,security:[{cookieAuth:[]}],tags:['Evidence'],
 parameters:[{name:'page',in:'query',schema:{type:'integer',minimum:1,default:1}},
 {name:'pageSize',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:20}},
 ...(['events','checkpoints'].includes(name)?['sequenceFrom','sequenceTo'].map(key=>({name:key,in:'query',schema:{type:'string',pattern:'^[1-9][0-9]*$'}})):[])],
 responses:{...errors,200:{description:'Página',content:{'application/json':{schema:z.toJSONSchema(schema)}}}}
});
export const evidencePaths={
 ...Object.fromEntries(Object.entries(resources).map(entry=>['/api/evidence/'+entry[0],{get:read(entry)}])),
 '/api/evidence/exports':{get:read(['exports',resources.exports]),post:{
 tags:['Evidence'],summary:'AUDITOR · Descargar evidencia global firmada',
 description:'Puede incluir datos de terceros. {} para todo o ambos límites inclusivos. report sólo filtra reportes.',
 security:[{cookieAuth:[],csrf:[]}],
 requestBody:{required:true,content:{'application/json':{schema:z.toJSONSchema(extractionSchema),example:extractionExample}}},
 responses:{...errors,200:{description:'ZIP',content:{'application/zip':{schema:{type:'string',format:'binary'}}}}}
 }}
};
