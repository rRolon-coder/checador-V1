import {incidentRefSchema,type IncidentRef,type CalendarDay} from '@checador/contracts';

export function sameIncident(a:IncidentRef,b:IncidentRef){
 return a.type===b.type&&a.movementId===b.movementId;
}

type RecordRow={id:string;action:string;operation_data:Record<string,unknown>};
export function coverage(refs:IncidentRef[],history:RecordRow[]){
 const revoked=new Set(history.filter(x=>x.action==='REVOKE_JUSTIFICATION').map(x=>x.operation_data.justificationId));
 const active=history.filter(x=>x.action==='JUSTIFY'&&!revoked.has(x.id));
 const legacyJustificationIds=active.filter(x=>!Array.isArray(x.operation_data.incidents)).map(x=>x.id);
 const targets=active.flatMap(x=>incidentRefSchema.array().parse(x.operation_data.incidents??[]).map(ref=>({...ref,justificationId:x.id})));
 const incidents:NonNullable<CalendarDay['incidents']>=refs.map(ref=>{
  const justificationId=targets.find(x=>sameIncident(x,ref))?.justificationId??null;
  return {...ref,justificationId,status:justificationId?'JUSTIFIED':'PENDING'};
 });
 const count=incidents.filter(x=>x.justificationId).length;
 for(const target of targets)if(!refs.some(x=>sameIncident(x,target)))incidents.push({...target,status:'RESOLVED_BY_CORRECTION'});
 const justificationStatus:CalendarDay['justificationStatus']=!refs.length?'NOT_APPLICABLE':!count?'NONE':count===refs.length?'FULL':'PARTIAL';
 return {incidents,legacyJustificationIds,justificationStatus,justified:justificationStatus==='FULL'};
}
