import {
  dashboardWorkersQuerySchema,calendarQuerySchema,
  dashboardStatisticsQuerySchema,
  operationalDashboardQuerySchema,
  reportExportQuerySchema,
  reportListQuerySchema,
  reportTypeSchema,
} from '@checador/contracts';
import { Router } from 'express';

import { requireAuthentication,requireRoles } from '../auth/auth-middleware.js';
import type { UserService } from '../users/user-service.js';
import { createExcelReport,createPdfReport } from './report-export.js';
import type { ReportService } from './report-service.js';

export function createReportRouter(users:UserService,reports:ReportService){
  const router=Router();router.use(requireAuthentication(users));router.use(requireRoles('ADMIN','AUDITOR'));
  router.get('/dashboard/workers',async(req,res,next)=>{try{const q=dashboardWorkersQuerySchema.parse(req.query);res.json(await reports.calendar({...q,from:q.date,to:q.date,view:'EFFECTIVE'}))}catch(error){next(error)}});
  router.param('type',(req,res,next,value)=>value==='OVERTIME_ESTIMATES'?requireRoles('ADMIN')(req,res,next):next());
  router.get('/calendar',async(req,res,next)=>{try{res.json(await reports.calendar(calendarQuerySchema.parse(req.query)));}catch(error){next(error);}});
  router.get('/dashboard/operational',async(req,res,next)=>{try{const query=operationalDashboardQuerySchema.parse(req.query);res.json(await reports.operational(query.date));}catch(error){next(error);}});
  router.get('/dashboard/statistics',async(req,res,next)=>{try{res.json(await reports.statistics(dashboardStatisticsQuerySchema.parse(req.query)));}catch(error){next(error);}});
  router.get('/reports/:type',async(req,res,next)=>{try{const type=reportTypeSchema.parse(req.params.type);res.json(await reports.report(type,reportListQuerySchema.parse(req.query)));}catch(error){next(error);}});
  router.get('/reports/:type/export',async(req,res,next)=>{try{const type=reportTypeSchema.parse(req.params.type);const query=reportExportQuerySchema.parse(req.query);const data=await reports.reportRows(type,query);const buffer=query.format==='xlsx'?await createExcelReport(type,query,data.rows,data.generatedAt):await createPdfReport(type,query,data.rows,data.generatedAt);const extension=query.format;res.setHeader('content-type',query.format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf');res.setHeader('content-disposition',`attachment; filename="report-${type.toLowerCase()}-${query.from}-${query.to}.${extension}"`);res.send(buffer);}catch(error){next(error);}});
  return router;
}
