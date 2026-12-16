import {Router} from 'express';
import type {Pool} from 'pg';
import {extractionSchema} from '@checador/contracts';
import {requireCsrf} from '../../shared/session.js';
import {requireAuthentication,requireRoles} from '../auth/auth-middleware.js';
import {FileSigningKeyProvider} from '../integrity/crypto.js';
import type {UserService} from '../users/user-service.js';
import {page,resources} from './queries.js';
import {generateEvidence} from './package.js';

export function evidenceRouter(pool:Pool,users:UserService,path:string){
 const router=Router();
 const provider=new FileSigningKeyProvider(path);
 router.use(requireAuthentication(users),requireRoles('AUDITOR'),(_req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  next();
 });
 for(const name of Object.keys(resources) as (keyof typeof resources)[]){
  router.get('/'+name,async(req,res)=>{res.json(await page(pool,name,req.query));});
 }
 router.post('/exports',requireCsrf,async(req,res)=>{
  const result=await generateEvidence(pool,provider,req.authUser!.id,extractionSchema.parse(req.body));
  res.attachment('evidencia-'+result.id+'.zip').send(result.buffer);
 });
 return router;
}
