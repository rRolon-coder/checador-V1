import { describe,expect,it } from 'vitest';
import { createEmployeeRequestSchema, updateEmployeeRequestSchema } from './employees.js';

it('acepta altas anteriores y valida fecha de contratación y NSS como texto', () => {
  expect(createEmployeeRequestSchema.safeParse({employeeNumber:'1',fullName:'Ana'}).success).toBe(true);
  expect(updateEmployeeRequestSchema.safeParse({hireDate:'2024-02-29',socialSecurityNumber:'01234567890'}).success).toBe(true);
  for (const hireDate of ['0000-01-01','2025-02-29','12/04/2020']) {
    expect(updateEmployeeRequestSchema.safeParse({hireDate}).success).toBe(false);
  }
  for (const socialSecurityNumber of [12345678901,'123','012345678901','0123456789A']) {
    expect(updateEmployeeRequestSchema.safeParse({socialSecurityNumber}).success).toBe(false);
  }
});
import { changeEmployeeStatusRequestSchema,createScheduleRequestSchema,createZoneRequestSchema,settingsExamples,workforceSettingsInputSchema,type ScheduleDay } from './index.js';

const days:ScheduleDay[]=[
  {weekday:1,isWorkday:true,startTime:'09:00',endTime:'18:00'},
  {weekday:2,isWorkday:true,startTime:'09:00',endTime:'18:00'},
  {weekday:3,isWorkday:true,startTime:'09:00',endTime:'18:00'},
  {weekday:4,isWorkday:true,startTime:'09:00',endTime:'18:00'},
  {weekday:5,isWorkday:true,startTime:'09:00',endTime:'18:00'},
  {weekday:6,isWorkday:false,startTime:null,endTime:null},
  {weekday:7,isWorkday:false,startTime:null,endTime:null},
];

describe('phase 3 contracts',()=>{
  it('requires a suspension reason',()=>expect(changeEmployeeStatusRequestSchema.safeParse({status:'SUSPENDED'}).success).toBe(false));
  it('accepts exactly seven valid schedule days',()=>expect(createScheduleRequestSchema.safeParse({name:'Oficina',days}).success).toBe(true));
  it('rejects overnight schedules',()=>expect(createScheduleRequestSchema.safeParse({name:'Noche',days:days.map(day=>day.weekday===1?{weekday:1,isWorkday:true,startTime:'22:00',endTime:'06:00'}:day)}).success).toBe(false));
  it('validates normalized circular zones',()=>{
    expect(createZoneRequestSchema.safeParse({name:'Centro',latitude:'19.432608',longitude:'-99.133209',radiusMeters:'75'}).success).toBe(true);
    expect(createZoneRequestSchema.safeParse({name:'Inválida',latitude:'91',longitude:'0',radiusMeters:'0'}).success).toBe(false);
    expect(createZoneRequestSchema.safeParse({name:'No canónica',latitude:'19.4300',longitude:'-99',radiusMeters:'75'}).success).toBe(false);
  });
  it('validates workforce defaults and bounds',()=>{
    expect(workforceSettingsInputSchema.parse(settingsExamples.workforce)).toEqual(settingsExamples.workforce);
    expect(workforceSettingsInputSchema.safeParse({entryLateMinutes:-1,exitEarlyMinutes:0,cutoffGraceMinutes:0}).success).toBe(false);
  });
});
