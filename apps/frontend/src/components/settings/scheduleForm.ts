import { createScheduleVersionRequestSchema, type ScheduleVersion } from '@checador/contracts';

export const weekdayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
// Form-only draft permits empty times. Only contract-validated values reach the API.
export function scheduleDraft(version?: ScheduleVersion) {
  return weekdayNames.map((_, index) => {
    const day = version?.days.find(day => day.weekday === index + 1);
    return {
      weekday: index + 1, isWorkday: day?.isWorkday ?? false,
      startTime: day?.startTime ?? '', endTime: day?.endTime ?? '',
      mealStartTime: day?.mealStartTime ?? '', mealEndTime: day?.mealEndTime ?? '',
    };
  });
}
export function validateSchedule(name: string, enabled: boolean, days: ReturnType<typeof scheduleDraft>) {
  return createScheduleVersionRequestSchema.safeParse({ name, enabled, days: days.map(day => day.isWorkday ? {
    ...day, mealStartTime: day.mealStartTime || null, mealEndTime: day.mealEndTime || null,
  } : { ...day, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null }) });
}
