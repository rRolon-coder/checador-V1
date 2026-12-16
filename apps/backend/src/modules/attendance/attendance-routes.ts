import { requireCsrf } from '../../shared/session.js';
import {webMovementSchema} from '@checador/contracts';
import { attendanceDayListQuerySchema, attendanceMovementListResponseSchema, idSchema, utcInstantSchema } from '@checador/contracts';
import { Router } from 'express';

import { ApiError } from '../../shared/errors.js';
import { requireAuthentication, requireRoles } from '../auth/auth-middleware.js';
import type { UserService } from '../users/user-service.js';
import type { AttendanceService } from './attendance-service.js';

export function createAttendanceRouter(users:UserService,attendance:AttendanceService){
  const router=Router();router.use(requireAuthentication(users));router.use(requireRoles('ADMIN','AUDITOR','EMPLOYEE'));
  const personalId=async(userId:string)=>{
    const id=await attendance.employeeIdForUser(userId);
    if(!id)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','La cuenta no está vinculada a un trabajador.');
    return id;
  };
  const attempts=new Map<string,number[]>();
  router.use('/me',requireRoles('EMPLOYEE'),(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
  router.get('/me/state',async(req,res)=>{
    res.json(await attendance.personalState(await personalId(req.authUser!.id)));
  });
  router.post('/me/movements',requireCsrf,async(req,res)=>{
    const at=new Date();
    const userId=req.authUser!.id;
    const recent=(attempts.get(userId)??[]).filter(t=>at.getTime()-t<60000);
    if(recent.length>=30)throw new ApiError(429,'RATE_LIMITED','Espera un minuto para volver a intentar.');
    attempts.set(userId,[...recent,at.getTime()]);
    const result=await attendance.registerWeb(await personalId(userId),userId,idSchema.parse(req.get('Idempotency-Key')),webMovementSchema.parse(req.body),at);
    res.status(result.created?201:200).json(result.receipt);
  });
  const employeeScope=async(userId:string,roles:string[])=>{if(roles.includes('ADMIN')||roles.includes('AUDITOR'))return undefined;const employeeId=await attendance.employeeIdForUser(userId);if(!employeeId)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','La cuenta no está vinculada a un trabajador.');await attendance.assertEmployeeWebAccess(employeeId);return employeeId;};
  router.get('/state',async(request,response,next)=>{try{const user=request.authUser!;const own=await employeeScope(user.id,user.roles);const requested=typeof request.query.employeeId==='string'?idSchema.parse(request.query.employeeId):undefined;const employeeId=own??requested;if(!employeeId)throw new ApiError(400,'EMPLOYEE_REQUIRED','Se requiere employeeId.');const at=typeof request.query.at==='string'?new Date(utcInstantSchema.parse(request.query.at)):new Date();response.json(await attendance.state(employeeId,at));}catch(error){next(error);}});
  router.get('/days',async(request,response,next)=>{try{const user=request.authUser!;const own=await employeeScope(user.id,user.roles);response.json(await attendance.list(attendanceDayListQuerySchema.parse(request.query),own));}catch(error){next(error);}});
  router.get('/days/:id',async(request,response,next)=>{try{const user=request.authUser!;const own=await employeeScope(user.id,user.roles);const day=await attendance.getDay(idSchema.parse(request.params.id));if(own&&day.employeeId!==own)throw new ApiError(403,'ACCESS_DENIED','No tienes permisos para consultar esta jornada.');response.json(day);}catch(error){next(error);}});
  router.get('/days/:id/movements',async(request,response,next)=>{try{const user=request.authUser!;const own=await employeeScope(user.id,user.roles);const day=await attendance.getDay(idSchema.parse(request.params.id));if(own&&day.employeeId!==own)throw new ApiError(403,'ACCESS_DENIED','No tienes permisos para consultar esta jornada.');response.json(attendanceMovementListResponseSchema.parse({items:day.movements}));}catch(error){next(error);}});
  return router;
}
