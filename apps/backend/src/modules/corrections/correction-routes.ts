import {
  completeAttendanceRequestSchema,
  correctAttendanceRequestSchema,
  idSchema,
  invalidateAttendanceRequestSchema,
  revokeJustificationRequestSchema,justifyAttendanceRequestSchema,
  attendanceHistoryQuerySchema,
  localDateSchema,
} from '@checador/contracts';
import { Router } from 'express';

import { ApiError } from '../../shared/errors.js';
import { requireCsrf } from '../../shared/session.js';
import type { AttendanceService } from '../attendance/attendance-service.js';
import { requireAuthentication,requireRoles } from '../auth/auth-middleware.js';
import type { UserService } from '../users/user-service.js';
import type { CorrectionService } from './correction-service.js';

export function createCorrectionRouter(users:UserService,attendance:AttendanceService,corrections:CorrectionService){
  const router=Router();router.use(requireAuthentication(users));router.use(requireRoles('ADMIN','AUDITOR','EMPLOYEE'));
  const ownEmployee=async(userId:string,roles:string[])=>{if(roles.includes('ADMIN')||roles.includes('AUDITOR'))return undefined;const employeeId=await attendance.employeeIdForUser(userId);if(!employeeId)throw new ApiError(403,'EMPLOYEE_ACCOUNT_NOT_LINKED','La cuenta no está vinculada a un trabajador.');await attendance.assertEmployeeWebAccess(employeeId);return employeeId;};
  router.get('/history',async(req,res,next)=>{try{const own=await ownEmployee(req.authUser!.id,req.authUser!.roles);res.json(await corrections.list(attendanceHistoryQuerySchema.parse(req.query),own));}catch(error){next(error);}});
  router.get('/history/:employeeId/:workDate',async(req,res,next)=>{try{const own=await ownEmployee(req.authUser!.id,req.authUser!.roles);const employeeId=idSchema.parse(req.params.employeeId);if(own&&own!==employeeId)throw new ApiError(403,'ACCESS_DENIED','No tienes permisos para consultar este historial.');res.json(await corrections.detail(employeeId,localDateSchema.parse(req.params.workDate)));}catch(error){next(error);}});
  router.post('/interventions/revoke-justification',requireRoles('ADMIN'),requireCsrf,async(req,res,next)=>{try{res.status(201).json(await corrections.intervene(req.authUser!.id,'REVOKE_JUSTIFICATION',revokeJustificationRequestSchema.parse(req.body)));}catch(error){next(error);}});
  router.post('/interventions/justify',requireRoles('ADMIN'),requireCsrf,async(req,res,next)=>{try{res.status(201).json(await corrections.intervene(req.authUser!.id,'JUSTIFY',justifyAttendanceRequestSchema.parse(req.body)));}catch(error){next(error);}});
  router.post('/interventions/complete',requireRoles('ADMIN'),requireCsrf,async(req,res,next)=>{try{res.status(201).json(await corrections.intervene(req.authUser!.id,'COMPLETE',completeAttendanceRequestSchema.parse(req.body)));}catch(error){next(error);}});
  router.post('/interventions/correct',requireRoles('ADMIN'),requireCsrf,async(req,res,next)=>{try{res.status(201).json(await corrections.intervene(req.authUser!.id,'CORRECT',correctAttendanceRequestSchema.parse(req.body)));}catch(error){next(error);}});
  router.post('/interventions/invalidate',requireRoles('ADMIN'),requireCsrf,async(req,res,next)=>{try{res.status(201).json(await corrections.intervene(req.authUser!.id,'INVALIDATE',invalidateAttendanceRequestSchema.parse(req.body)));}catch(error){next(error);}});
  return router;
}
