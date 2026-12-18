import {z} from 'zod';
import {authorizationInputSchema,authorizationSchema,rateInputSchema,rateSchema,periodSchema,estimateSchema,overtimePage,overtimeBalanceSchema} from '@checador/contracts';
const paths:Record<string,unknown>={};
const content=(s:z.ZodType)=>({'application/json':{schema:z.toJSONSchema(s)}});
function add(path:string,summary:string,response:z.ZodType,input?:z.ZodType,method='get',page=false){
 const parameters:unknown[]=[];
 if(path.includes('{id}'))parameters.push({name:'id',in:'path',required:true,schema:{type:'string',format:'uuid'}});
 if(input)parameters.push({name:'X-CSRF-Token',in:'header',required:true,schema:{type:'string'}});
 if(page){
  for(const name of ['page','pageSize'])parameters.push({name,in:'query',schema:{type:'integer',minimum:1}});
  if(!path.includes('/me/'))parameters.push({name:'employeeId',in:'query',schema:{type:'string',format:'uuid'}});
  if(!path.endsWith('balances')){
   for(const name of ['from','to'])parameters.push({name,in:'query',schema:{type:'string',format:'date'}});
   parameters.push({name:'status',in:'query',schema:{type:'string',enum:['ACTIVE','COMPLETED','AUTO_CLOSED','INCOMPLETE']}});
  }
 }
 const key='/api/'+path;
 paths[key]={...(paths[key] as object),[method]:{summary,tags:['Overtime'],parameters,security:[{cookieAuth:[]}],
 ...(input?{requestBody:{required:true,content:content(input)}}:{}),
 responses:{[method==='post'?201:200]:{description:'Resultado',content:content(page?overtimePage(response):response)},default:{description:'Error',content:{'application/json':{schema:{$ref:'#/components/schemas/ApiError'}}}}}}};
}
const employee='employees/{id}/overtime',rate='settings/overtime-rate';
add(employee,'ADMIN/AUDITOR · saldo',overtimeBalanceSchema);
add(employee+'/authorization','ADMIN · autorización inmediata',authorizationSchema,authorizationInputSchema,'put');
add(employee+'/authorization/history','ADMIN/AUDITOR · autorizaciones',z.object({items:z.array(authorizationSchema)}));
add(rate,'ADMIN · tarifa vigente',rateSchema.nullable());
add(rate,'ADMIN · tarifa desde mañana',rateSchema,rateInputSchema,'post');
add(rate+'/history','ADMIN · tarifas',z.object({items:z.array(rateSchema)}));
add('attendance/me/overtime','EMPLOYEE · saldo propio',overtimeBalanceSchema);
add('attendance/me/overtime/history','EMPLOYEE · periodos propios',periodSchema,undefined,'get',true);
add('overtime/balances','ADMIN/AUDITOR · saldos',overtimeBalanceSchema,undefined,'get',true);
add('overtime/estimates','ADMIN · estimaciones',estimateSchema,undefined,'get',true);
add('overtime/periods','ADMIN/AUDITOR · periodos',periodSchema,undefined,'get',true);
add('overtime/periods/{id}','ADMIN/AUDITOR · periodo',periodSchema);
export {paths as overtimePaths};
