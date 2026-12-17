import { bindEmployeePhoneRequestSchema,changeEmployeeStatusRequestSchema,createEmployeeRequestSchema,employeeConfigurationSnapshotSchema,employeeDetailSchema,employeeListQuerySchema,employeeListResponseSchema,employeePhoneHistoryResponseSchema,employeeStatusHistoryResponseSchema,idSchema,linkEmployeeAccountRequestSchema,scheduleAssignmentHistoryResponseSchema,updateEmployeeRequestSchema,zoneAssignmentHistoryResponseSchema,assignScheduleRequestSchema,assignZoneRequestSchema } from '@checador/contracts';
import { Router } from 'express';
import { z } from 'zod';
import { requireCsrf } from '../../shared/session.js';
import { requireAuthentication,requireRoles } from '../auth/auth-middleware.js';
import type { UserService } from '../users/user-service.js';
import type { ScheduleService } from '../schedules/schedule-service.js';
import type { ZoneService } from '../zones/zone-service.js';
import type { EmployeeService } from './employee-service.js';

const snapshotQuery=z.object({at:z.iso.datetime().optional()});

export function createEmployeeRouter(users:UserService,employees:EmployeeService,schedules:ScheduleService,zones:ZoneService){
  const router=Router();router.use(requireAuthentication(users));
  router.get('/',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(employeeListResponseSchema.parse(await employees.list(employeeListQuerySchema.parse(req.query)))));
  router.post('/',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(employeeDetailSchema.parse(await employees.create(req.authUser!.id,createEmployeeRequestSchema.parse(req.body)))));
  router.get('/:id',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(employeeDetailSchema.parse(await employees.get(idSchema.parse(req.params.id), req.authUser!.roles.includes('ADMIN')))));
  router.patch('/:id',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.json(employeeDetailSchema.parse(await employees.update(req.authUser!.id,idSchema.parse(req.params.id),updateEmployeeRequestSchema.parse(req.body)))));
  router.put('/:id/account',requireRoles('ADMIN'),requireCsrf,async(req,res)=>{const input=linkEmployeeAccountRequestSchema.parse(req.body);res.json(employeeDetailSchema.parse(await employees.linkAccount(req.authUser!.id,idSchema.parse(req.params.id),input.userId)))});
  router.get('/:id/status',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(employeeStatusHistoryResponseSchema.parse(await employees.getStatusHistory(idSchema.parse(req.params.id)))));
  router.post('/:id/status',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(await employees.changeStatus(req.authUser!.id,idSchema.parse(req.params.id),changeEmployeeStatusRequestSchema.parse(req.body))));
  router.get('/:id/phones',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(employeePhoneHistoryResponseSchema.parse(await employees.getPhoneHistory(idSchema.parse(req.params.id)))));
  router.post('/:id/phones',requireRoles('ADMIN'),requireCsrf,async(req,res)=>{const input=bindEmployeePhoneRequestSchema.parse(req.body);res.status(201).json(await employees.bindPhone(req.authUser!.id,idSchema.parse(req.params.id),input.phone))});
  router.delete('/:id/phones/current',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(await employees.unbindPhone(req.authUser!.id,idSchema.parse(req.params.id))));
  router.get('/:id/configurations',requireRoles('ADMIN','AUDITOR'),async(req,res)=>{const query=snapshotQuery.parse(req.query);res.json(employeeConfigurationSnapshotSchema.parse(await employees.getConfigurationSnapshot(idSchema.parse(req.params.id),query.at?new Date(query.at):new Date())))});
  router.get('/:id/schedule/history',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(scheduleAssignmentHistoryResponseSchema.parse(await schedules.assignmentHistory(idSchema.parse(req.params.id)))));
  router.post('/:id/schedule',requireRoles('ADMIN'),requireCsrf,async(req,res)=>{const input=assignScheduleRequestSchema.parse(req.body);res.status(201).json(await schedules.assign(req.authUser!.id,idSchema.parse(req.params.id),input.scheduleId))});
  router.delete('/:id/schedule',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(await schedules.assign(req.authUser!.id,idSchema.parse(req.params.id),null)));
  router.get('/:id/zones/history',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(zoneAssignmentHistoryResponseSchema.parse(await zones.assignmentHistory(idSchema.parse(req.params.id)))));
  router.post('/:id/zones',requireRoles('ADMIN'),requireCsrf,async(req,res)=>{const input=assignZoneRequestSchema.parse(req.body);res.status(201).json(await zones.assign(req.authUser!.id,idSchema.parse(req.params.id),input.zoneId,'GRANT'))});
  router.delete('/:id/zones/:zoneId',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(await zones.assign(req.authUser!.id,idSchema.parse(req.params.id),idSchema.parse(req.params.zoneId),'REVOKE')));
  return router;
}
