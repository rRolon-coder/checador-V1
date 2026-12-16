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
  days[0] = { weekday: 1, isWorkday: true, startTime: '22:00', endTime: '06:00' };
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  days[0].endTime = '';
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  days[0].startTime = '09:00'; days[0].endTime = '18:00';
  expect(validateSchedule('Horario', true, days).success).toBe(true);
});
