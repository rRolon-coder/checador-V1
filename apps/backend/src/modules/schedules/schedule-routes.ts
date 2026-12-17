import { assignedEmployeeListResponseSchema,createScheduleRequestSchema,createScheduleVersionRequestSchema,idSchema,paginationQuerySchema,scheduleHistoryResponseSchema,scheduleListResponseSchema,scheduleSchema,scheduleVersionSchema } from '@checador/contracts';
import { Router } from 'express';
import { z } from 'zod';
import { requireCsrf } from '../../shared/session.js';
import { requireAuthentication,requireRoles } from '../auth/auth-middleware.js';
import type { UserService } from '../users/user-service.js';
import type { ScheduleService } from './schedule-service.js';
const querySchema=paginationQuerySchema.extend({search:z.string().trim().max(100).optional(),enabled:z.enum(['true','false']).transform(v=>v==='true').optional()});
export function createScheduleRouter(users:UserService,schedules:ScheduleService){const router=Router();router.use(requireAuthentication(users));
router.get('/',requireRoles('ADMIN','AUDITOR'),async(req,res)=>{const q=querySchema.parse(req.query);res.json(scheduleListResponseSchema.parse(await schedules.list(q.page,q.pageSize,q.search,q.enabled)))});
router.post('/preview',requireRoles('ADMIN'),requireCsrf,async(req,res)=>{const body=createScheduleRequestSchema.parse(req.body);res.json(await schedules.preview(body.days,req.query.version!=='true'))});
router.post('/',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(scheduleVersionSchema.parse(await schedules.create(req.authUser!.id,createScheduleRequestSchema.parse(req.body)))));
router.get('/:id',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(scheduleSchema.parse(await schedules.get(idSchema.parse(req.params.id)))));
router.get('/:id/versions',requireRoles('ADMIN','AUDITOR'),async(req,res)=>res.json(scheduleHistoryResponseSchema.parse(await schedules.history(idSchema.parse(req.params.id)))));
router.get('/:id/employees',requireRoles('ADMIN','AUDITOR'),async(req,res)=>{const q=paginationQuerySchema.parse(req.query);res.json(assignedEmployeeListResponseSchema.parse(await schedules.assignedEmployees(idSchema.parse(req.params.id),q.page,q.pageSize)))});
router.post('/:id/versions',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(scheduleVersionSchema.parse(await schedules.createVersion(req.authUser!.id,idSchema.parse(req.params.id),createScheduleVersionRequestSchema.parse(req.body)))));
router.post('/:id/deactivate',requireRoles('ADMIN'),requireCsrf,async(req,res)=>res.status(201).json(scheduleVersionSchema.parse(await schedules.deactivate(req.authUser!.id,idSchema.parse(req.params.id)))));
return router;}
