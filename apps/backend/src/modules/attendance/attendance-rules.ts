import type { AttendanceClassification, AttendanceMovementType, AttendanceOperationalState } from '@checador/contracts';

import { ApiError } from '../../shared/errors.js';

export function nextAttendanceState(state: AttendanceOperationalState, movement: AttendanceMovementType): AttendanceOperationalState {
  if(state==='WORKING'&&movement==='OVERTIME_START')return 'WORKING';
  if(state==='WORKING'&&movement==='MEAL_START')return 'ON_MEAL';
  if(state==='ON_MEAL'&&movement==='MEAL_END')return 'WORKING';
  if(state==='ON_MEAL'&&movement==='CHECK_OUT')return 'OUTSIDE';
  if (state === 'OUTSIDE' && movement === 'CHECK_IN') return 'WORKING';
  if (state === 'WORKING' && movement === 'TEMPORARY_EXIT') return 'ON_PERMISSION';
  if (state === 'ON_PERMISSION' && movement === 'TEMPORARY_RETURN') return 'WORKING';
  if ((state === 'WORKING' || state === 'ON_PERMISSION') && movement === 'CHECK_OUT') return 'OUTSIDE';
  throw new ApiError(409, 'INVALID_ATTENDANCE_TRANSITION', 'El movimiento no es válido para el estado de asistencia actual.');
}

export function availableMovements(state: AttendanceOperationalState, open: boolean): AttendanceMovementType[] {
  if(open&&state==='ON_MEAL')return ['MEAL_END','CHECK_OUT'];
  if (!open) return [];
  if (state === 'WORKING') return ['TEMPORARY_EXIT', 'CHECK_OUT'];
  if (state === 'ON_PERMISSION') return ['TEMPORARY_RETURN', 'CHECK_OUT'];
  return [];
}

export function classifyCheckIn(effectiveAt: Date, scheduledAt: Date, toleranceMinutes: number): AttendanceClassification {
  return effectiveAt.getTime() <= scheduledAt.getTime() + toleranceMinutes * 60_000 ? 'ON_TIME' : 'LATE';
}

export function classifyCheckOut(effectiveAt: Date, scheduledAt: Date, toleranceMinutes: number): AttendanceClassification {
  const earlyLimit = scheduledAt.getTime() - toleranceMinutes * 60_000;
  if (effectiveAt.getTime() < earlyLimit) return 'EARLY';
  if (effectiveAt.getTime() <= scheduledAt.getTime()) return 'ON_TIME';
  return 'AFTER_SCHEDULE';
}
