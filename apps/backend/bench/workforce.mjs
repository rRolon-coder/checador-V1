import {randomUUID} from 'node:crypto';
import console from 'node:console';
import {EmployeeService} from '../dist/modules/employees/employee-service.js';
import {ScheduleService} from '../dist/modules/schedules/schedule-service.js';
import {SettingsService} from '../dist/modules/settings/settings-service.js';
import {ZoneService} from '../dist/modules/zones/zone-service.js';
import {AttendanceService} from '../dist/modules/attendance/attendance-service.js';
import {CorrectionService} from '../dist/modules/corrections/correction-service.js';
const date=(d)=>new Date(Date.UTC(2030,0,7+d)).toISOString().slice(0,10);
export async function seedWorkforce(db,events,days,size,extend){
 const attendance=new AttendanceService(db,events), corrections=new CorrectionService(db,events);
 const actor=randomUUID();
 await db.query("insert into users(id,username,display_name,password_hash,enabled,must_change_password) values($1,'fixture','Fixture','unused',true,false)",[actor]);
 await db.query("insert into user_roles(user_id,role)values($1,'ADMIN')",[actor]);
 const employees=new EmployeeService(db,events), schedules=new ScheduleService(db,events);
 const zones=new ZoneService(db,events), settings=new SettingsService(db,events);
 await settings.initialize(actor);
 const coords={latitude:19.43,longitude:-99.13};
 const zone=await zones.create(actor,{name:'Centro',latitude:'19.43',longitude:'-99.13',radiusMeters:'100'});
 const schedule=await schedules.create(actor,{name:'Laboral',days:[1,2,3,4,5,6,7].map(weekday=>weekday===7?{weekday,isWorkday:false,startTime:null,endTime:null,mealStartTime:null,mealEndTime:null}:{weekday,isWorkday:true,startTime:'09:00',endTime:'18:00',mealStartTime:'14:00',mealEndTime:'15:00'})});
 for(let i=0;i<size;i++){
  const {id:employeeId}=await employees.create(actor,{employeeNumber:'T'+String(i).padStart(3,'0'),fullName:'Persona '+i});
  await schedules.assign(actor,employeeId,schedule.scheduleId);
  await zones.assign(actor,employeeId,zone.zoneId,'GRANT');
  for(let d=0;d<days;d++){
   if(d%7===6||(d+i)%29===0)continue;
   const send=(type,h)=>{const effectiveAt=new Date(date(d)+'T'+h+':00-06:00');return attendance.registerMovement({employeeId,type,...coords,effectiveAt,receivedAt:effectiveAt,...type==='TEMPORARY_EXIT'?{reason:'Prueba'}:{}})};
   await send('CHECK_IN',(d+i)%4?'09:00':'09:25');
   if((d+i)%8===0){await send('TEMPORARY_EXIT','11:00');await send('TEMPORARY_RETURN','11:20')}
   if((d+i)%13){await send('MEAL_START','14:10');await send('MEAL_END','15:00')}
   const exit=await send('CHECK_OUT','18:00');
   if((d+i)%31===0)await corrections.intervene(actor,'CORRECT',{employeeId,workDate:date(d),movementId:exit.id,expectedRevision:0,changes:{effectiveAt:new Date(date(d)+'T17:30:00-06:00').toISOString()},reason:'Prueba'});
  }
  console.log('seed',i+1);
 }
 await extend?.({actor,employees,schedules,zones,zone,schedule,settings});
}
