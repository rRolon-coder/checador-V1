import { expect, it } from 'vitest';
import { scheduleDraft, validateSchedule } from './scheduleForm';

it('produce siete días distintos y no inventa horas en el borrador', () => {
  const draft = scheduleDraft();
  expect(draft.map(day => day.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(draft.every(day => day.startTime === '' && day.endTime === '')).toBe(true);
  const parsed = validateSchedule('Horario', true, draft);
  expect(parsed.success).toBe(true);
  if (parsed.success) expect(parsed.data.days.every(day => day.startTime === null && day.endTime === null)).toBe(true);
});
it('rechaza intervalo invertido, cruce de medianoche y horas faltantes', () => {
  const days = scheduleDraft();
  const firstDay = days[0];
  if (!firstDay) throw new Error('El borrador debe contener el primer día de la semana.');
  days[0] = { ...firstDay, weekday: 1, isWorkday: true, startTime: '22:00', endTime: '06:00', mealStartTime: '', mealEndTime: '' };
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  days[0].endTime = '';
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  days[0].startTime = '09:00'; days[0].endTime = '18:00';
  expect(validateSchedule('Horario', true, days).success).toBe(true);
});

it('conserva comidas nulas en descansos y exige un intervalo dentro de la jornada', () => {
  const days = scheduleDraft();
  const firstDay = days[0];
  if (!firstDay) throw new Error('El borrador debe contener el primer día de la semana.');
  const configuredFirstDay = { ...firstDay, weekday: firstDay.weekday, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '14:00', mealEndTime: '15:00' };
  days[0] = configuredFirstDay;
  const parsed = validateSchedule('Horario', true, days);
  expect(parsed.success).toBe(true);
  if (parsed.success) {
    expect(parsed.data.days[0]).toMatchObject({ mealStartTime: '14:00', mealEndTime: '15:00' });
    expect(parsed.data.days[1]).toMatchObject({ startTime: null, endTime: null, mealStartTime: null, mealEndTime: null });
  }
  configuredFirstDay.mealEndTime = '';
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  configuredFirstDay.mealEndTime = '19:00';
  expect(validateSchedule('Horario', true, days).success).toBe(false);
});
