import { mealSchema } from '@checador/contracts';
import type { AttendanceMovementType, AttendanceOperationalState } from '@checador/contracts';
import { z } from 'zod';
import workingIcon from '../assets/icons/States/mdi_briefcase-clock-green.svg';
import outsideIcon from '../assets/icons/States/mdi_briefcase-off-red.svg';
import mealStateIcon from '../assets/icons/employee-meal-state.svg';
import mealMovementIcon from '../assets/icons/employee-briefcase-meal.svg';
import temporaryPermissionIcon from '../assets/icons/employee-temporary-permission.svg';
import temporaryExitIcon from '../assets/icons/employee-temporary-exit.svg';
import overtimeIcon from '../assets/icons/employee-overtime.svg';

type AttendancePresentation = { label: string; icon: string; color: string };
export type MealPresentation = z.infer<typeof mealSchema>;

export const mealIncidentPresentation: Record<MealPresentation['incidents'][number], string> = {
  MEAL_NOT_TAKEN: 'Comida no tomada',
  MEAL_RETURN_LATE: 'Regreso de comida tardío',
  MEAL_RETURN_MISSING: 'Regreso de comida no registrado',
  MEAL_PARTIAL_OVERLAP: 'Traslape parcial con la jornada',
};

export function unknownOrMinutes(value: number | null | undefined): string {
  return value == null ? 'Desconocido' : `${value} min`;
}

export function mealIncidentLabel(value: MealPresentation['incidents'][number]): string {
  return mealIncidentPresentation[value];
}

export const operationalStatePresentation: Record<AttendanceOperationalState, AttendancePresentation> = {
  WORKING: { label: 'En jornada', icon: workingIcon, color: '#75A7A8' },
  ON_PERMISSION: { label: 'En salida temporal', icon: temporaryPermissionIcon, color: '#4A90E2' },
  ON_MEAL: { label: 'En almuerzo', icon: mealStateIcon, color: '#DF9F64' },
  OUTSIDE: { label: 'Fuera de jornada', icon: outsideIcon, color: '#B85A5B' },
};

// Return and check-in share the working icon; no separate return asset is supplied.
export const movementPresentation: Record<AttendanceMovementType, AttendancePresentation> = {
  CHECK_IN: { label: 'Entrada a jornada', icon: workingIcon, color: '#5FC2B7' },
  TEMPORARY_EXIT: { label: 'Salida temporal', icon: temporaryExitIcon, color: '#4A90E2' },
  TEMPORARY_RETURN: { label: 'Regreso de salida temporal', icon: workingIcon, color: '#5FC2B7' },
  MEAL_START: { label: 'Inicio de comida', icon: mealMovementIcon, color: '#DF9F64' },
  MEAL_END: { label: 'Regreso de comida', icon: mealMovementIcon, color: '#DF9F64' },
  CHECK_OUT: { label: 'Salida definitiva', icon: outsideIcon, color: '#CF5D5D' },
  OVERTIME_START: { label: 'Inicio de horas extra', icon: overtimeIcon, color: '#7B9094' },
};
