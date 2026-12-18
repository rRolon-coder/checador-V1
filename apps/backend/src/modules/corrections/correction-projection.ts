import type {IncidentRef} from '@checador/contracts';
import { Temporal } from '@js-temporal/polyfill';
import {
  attendanceEffectiveDaySchema,
  type AttendanceDayDetail,
  type AttendanceEffectiveDay,
  type AttendanceMovementType,
} from '@checador/contracts';

import { ApiError } from '../../shared/errors.js';
import { nextAttendanceState } from '../attendance/attendance-rules.js';

export interface AdministrativeMovementData {
  id:string;
  type:AttendanceMovementType;
  effectiveAt:string;
  reason:string|null;
}

export type ProjectionOperation =
  | {action:'REVOKE_JUSTIFICATION';scope:'DAY';justificationId:string}
  | {action:'JUSTIFY';incidents?:IncidentRef[];partial?:boolean;scope:'DAY'|'MOVEMENT';targetMovementId?:string}
  | {action:'COMPLETE';scope:'DAY'|'MOVEMENT';movements:AdministrativeMovementData[]}
  | {action:'CORRECT';scope:'MOVEMENT';targetMovementId:string;changes:{type?:AttendanceMovementType;effectiveAt?:string;reason?:string|null}}
  | {action:'INVALIDATE';scope:'DAY'|'MOVEMENT';targetMovementId?:string};

export function originalProjection(employeeId:string,workDate:string,original:AttendanceDayDetail|null):AttendanceEffectiveDay{
  return attendanceEffectiveDaySchema.parse({
    employeeId,workDate,originalDayId:original?.id??null,disposition:'ATTENDANCE',
    status:original?.status??null,revision:0,justification:null,latestInterventionId:null,
    movements:(original?.movements??[]).map(movement=>({
      id:movement.id,type:movement.type,effectiveAt:movement.effectiveAt,reason:movement.reason,
      classification:movement.classification,origin:'ORDINARY',originalMovementId:movement.id,
      lastInterventionId:null,includedInEffective:true,justification:null,
      originalEvidence:{receivedAt:movement.receivedAt,recordedAt:movement.recordedAt,latitude:movement.latitude,
        longitude:movement.longitude,distanceMeters:movement.distanceMeters,zoneId:movement.zoneId,zoneVersionId:movement.zoneVersionId},
    })),
  });
}

function targetMovement(projection:AttendanceEffectiveDay,id:string|undefined){
  if(id===undefined)throw new ApiError(400,'ATTENDANCE_INTERVENTION_TARGET_REQUIRED','La intervención requiere un movimiento.');
  const movement=projection.movements.find(item=>item.id===id);
  if(!movement)throw new ApiError(404,'ATTENDANCE_EFFECTIVE_MOVEMENT_NOT_FOUND','El movimiento efectivo no existe.');
  return movement;
}

export function applyProjectionOperation(current:AttendanceEffectiveDay,operation:ProjectionOperation,interventionId:string,reason:string,timezone:string):AttendanceEffectiveDay{
  const projection=structuredClone(current);
  projection.revision+=1;projection.latestInterventionId=interventionId;
  if(operation.action==='REVOKE_JUSTIFICATION'){
    if(projection.disposition==='JUSTIFIED_ABSENCE'){
      projection.disposition='NO_RECORD';projection.justification=null;
    }
    return projection;
  }
  if(operation.action==='JUSTIFY'){
    if(operation.partial){
      if(operation.incidents?.some(x=>x.type==='WORKDAY_NO_RECORD')){projection.disposition='JUSTIFIED_ABSENCE';projection.justification=reason}
      return projection;
    }
    if(operation.scope==='DAY'){
      projection.justification=reason;
      if(projection.movements.filter(item=>item.includedInEffective).length===0)projection.disposition='JUSTIFIED_ABSENCE';
    }else targetMovement(projection,operation.targetMovementId).justification=reason;
  }else if(operation.action==='COMPLETE'){
    projection.disposition='ATTENDANCE';projection.justification=null;
    projection.movements.push(...operation.movements.map(movement=>({
      ...movement,classification:null,origin:'ADMINISTRATIVE' as const,originalMovementId:null,
      lastInterventionId:interventionId,includedInEffective:true,justification:null,originalEvidence:null,
    })));
  }else if(operation.action==='CORRECT'){
    const movement=targetMovement(projection,operation.targetMovementId);
    Object.assign(movement,operation.changes,{origin:'ADMINISTRATIVE',lastInterventionId:interventionId,includedInEffective:true,classification:null});
  }else if(operation.scope==='DAY'){
    projection.disposition='INVALIDATED';projection.status=null;
  }else{
    targetMovement(projection,operation.targetMovementId).includedInEffective=false;
  }
  validateProjection(projection,timezone);
  if(operation.action==='COMPLETE'&&operation.scope==='DAY'&&projection.status!=='COMPLETED'){
    throw new ApiError(409,'ATTENDANCE_EFFECTIVE_SEQUENCE_INVALID','Una jornada completada debe terminar con una salida definitiva coherente.');
  }
  return attendanceEffectiveDaySchema.parse(projection);
}

export function validateProjection(projection:AttendanceEffectiveDay,timezone:string):void{
  if(projection.disposition==='INVALIDATED'){projection.status=null;return;}
  const included=projection.movements.filter(item=>item.includedInEffective).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt)||a.id.localeCompare(b.id));
  projection.movements.sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt)||a.id.localeCompare(b.id));
  if(included.length===0){
    if(projection.disposition!=='JUSTIFIED_ABSENCE')throw new ApiError(409,'ATTENDANCE_EFFECTIVE_SEQUENCE_INVALID','La jornada efectiva no puede quedar vacía sin una justificación de ausencia.');
    projection.status=null;return;
  }
  projection.disposition='ATTENDANCE';
  let state:'OUTSIDE'|'WORKING'|'ON_PERMISSION'|'ON_MEAL'='OUTSIDE';let previous='';
  let overtime=false;
  for(const movement of included){
    if(overtime&&['OVERTIME_START','MEAL_START'].includes(movement.type))throw new ApiError(409,'OVERTIME_INVALID_STATE','Periodo extraordinario incompatible.');
    if(movement.type==='OVERTIME_START')overtime=true;
    const localDate=Temporal.Instant.from(movement.effectiveAt).toZonedDateTimeISO(timezone).toPlainDate().toString();
    if(localDate!==projection.workDate)throw new ApiError(409,'ATTENDANCE_EFFECTIVE_DATE_CONFLICT','Todos los movimientos efectivos deben pertenecer al día laboral reconocido.');
    if(previous!==''&&movement.effectiveAt<=previous)throw new ApiError(409,'ATTENDANCE_EFFECTIVE_SEQUENCE_INVALID','Los movimientos efectivos deben conservar un orden temporal estricto.');
    if(movement.type==='TEMPORARY_EXIT'&&!movement.reason)throw new ApiError(409,'ATTENDANCE_EFFECTIVE_SEQUENCE_INVALID','La salida temporal efectiva requiere un motivo.');
    try{state=nextAttendanceState(state,movement.type);}catch{throw new ApiError(409,'ATTENDANCE_EFFECTIVE_SEQUENCE_INVALID','La secuencia efectiva de movimientos no es coherente.');}
    previous=movement.effectiveAt;
  }
  projection.status=state==='OUTSIDE'?'COMPLETED':'INCOMPLETE';
}
