import * as contracts from '@checador/contracts';
import { z } from 'zod';

const json=(schema:z.ZodType)=>z.toJSONSchema(schema,{target:'draft-2020-12',unrepresentable:'any'});
const response=(description:string,schema?:string,example?:unknown)=>({description,...(schema?{content:{'application/json':{schema:{$ref:`#/components/schemas/${schema}`},...(example===undefined?{}:{example})}}}:{})});
const security={security:[{cookieAuth:[]}]};
const errors={'400':response('Parámetros inválidos','ApiError'),'401':response('Sesión ausente o expirada','ApiError'),'403':response('Perfil o recurso no autorizado','ApiError'),'404':response('Jornada no encontrada','ApiError')};
const id={name:'id',in:'path',required:true,schema:{type:'string',format:'uuid'}};
const paging=[{name:'page',in:'query',schema:{type:'integer',minimum:1,default:1}},{name:'pageSize',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:20}}];

export const phase4Tags=[{name:'Attendance',description:'Consulta de jornadas, movimientos y estado. Registro personal con sesión EMPLOYEE.'}];
export const phase4Paths:Record<string,unknown>={
  '/api/attendance/me/state':{get:{...security,tags:['Attendance'],summary:'Acciones propias de EMPLOYEE',responses:{200:response('Estado personal','PersonalState'),...errors}}},
  '/api/attendance/me/movements':{post:{...security,tags:['Attendance'],summary:'Checada propia EMPLOYEE. Motivo sólo para TEMPORARY_EXIT y obligatorio en ese caso.',
    parameters:['Idempotency-Key','X-CSRF-Token'].map(name=>({name,in:'header',required:true,schema:{type:'string',...(name==='Idempotency-Key'?{format:'uuid'}:{})}})),
    requestBody:{required:true,content:{'application/json':{schema:json(contracts.webMovementSchema),example:{type:'CHECK_IN',location:{latitude:19,longitude:-103,accuracyMeters:8}}}}},
    responses:{200:response('Reintento','WebReceipt'),201:response('Registrado','WebReceipt'),...errors,409:response('Conflicto','ApiError'),429:response('Límite','ApiError'),503:response('No disponible','ApiError')}}},
  '/api/attendance/state':{get:{tags:['Attendance'],summary:'Consultar estado de asistencia',description:'EMPLOYEE consulta únicamente su estado. ADMIN y AUDITOR indican employeeId.',...security,parameters:[{name:'employeeId',in:'query',schema:{type:'string',format:'uuid'}},{name:'at',in:'query',schema:{type:'string',format:'date-time'}}],responses:{'200':response('Estado actual','AttendanceState',contracts.attendanceExamples.state),...errors}}},
  '/api/attendance/days':{get:{tags:['Attendance'],summary:'Listar jornadas',description:'EMPLOYEE queda restringido por el servidor a su propio trabajador.',...security,parameters:[...paging,{name:'employeeId',in:'query',schema:{type:'string',format:'uuid'}},{name:'from',in:'query',schema:{type:'string',format:'date'}},{name:'to',in:'query',schema:{type:'string',format:'date'}},{name:'status',in:'query',schema:{type:'string',enum:['OPEN','COMPLETED','INCOMPLETE']}}],responses:{'200':response('Listado paginado','AttendanceDayListResponse',{items:[contracts.attendanceExamples.day],page:1,pageSize:20,total:1}),...errors}}},
  '/api/attendance/days/{id}':{parameters:[id],get:{tags:['Attendance'],summary:'Consultar jornada y movimientos',...security,responses:{'200':response('Detalle','AttendanceDayDetail'),...errors}}},
  '/api/attendance/days/{id}/movements':{parameters:[id],get:{tags:['Attendance'],summary:'Consultar movimientos de una jornada',...security,responses:{'200':response('Movimientos','AttendanceMovementListResponse'),...errors}}},
};
export const phase4Schemas={PersonalState:json(contracts.personalStateSchema),WebReceipt:json(contracts.webReceiptSchema),
  AttendanceState:json(contracts.attendanceStateSchema),AttendanceDaySummary:json(contracts.attendanceDaySummarySchema),AttendanceDayDetail:json(contracts.attendanceDayDetailSchema),AttendanceDayListResponse:json(contracts.attendanceDayListResponseSchema),AttendanceMovement:json(contracts.attendanceMovementSchema),AttendanceMovementListResponse:json(contracts.attendanceMovementListResponseSchema),
};
