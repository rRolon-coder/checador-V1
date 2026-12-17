import { mealSchema } from '@checador/contracts';
import type { AttendanceMovementType, AttendanceOperationalState } from '@checador/contracts';
import { z } from 'zod';
import workingIcon from '../assets/icons/States/mdi_briefcase-clock-green.svg';
import permissionIcon from '../assets/icons/States/material-symbols_briefcase-meal-yellow.svg';
import outsideIcon from '../assets/icons/States/mdi_briefcase-off-red.svg';
import movementWorkingIcon from '../assets/icons/States/mdi_briefcase-clock-blue.svg';
import movementPermissionIcon from '../assets/icons/States/material-symbols_briefcase-meal-blue.svg';
import movementOutsideIcon from '../assets/icons/States/mdi_briefcase-off-blue.png';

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
  ON_PERMISSION: { label: 'Fuera con permiso', icon: permissionIcon, color: '#E0B57D' },
  ON_MEAL: { label: 'En comida', icon: permissionIcon, color: '#E0B57D' },
  OUTSIDE: { label: 'Fuera de jornada', icon: outsideIcon, color: '#B85A5B' },
};

// Return and check-in share the working icon; no separate return asset is supplied.
export const movementPresentation: Record<AttendanceMovementType, AttendancePresentation> = {
  CHECK_IN: { label: 'Entrada a jornada', icon: movementWorkingIcon, color: '#30579F' },
  TEMPORARY_EXIT: { label: 'Salida temporal', icon: movementPermissionIcon, color: '#30579F' },
  TEMPORARY_RETURN: { label: 'Regreso de salida temporal', icon: movementWorkingIcon, color: '#30579F' },
  MEAL_START: { label: 'Inicio de comida', icon: movementPermissionIcon, color: '#30579F' },
  MEAL_END: { label: 'Regreso de comida', icon: movementWorkingIcon, color: '#30579F' },
  CHECK_OUT: { label: 'Salida definitiva', icon: movementOutsideIcon, color: '#30579F' },
};
