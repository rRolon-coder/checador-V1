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

it('rechaza días duplicados o faltantes y conserva exactamente siete días válidos', () => {
  const days = scheduleDraft();
  const first = days[0];
  if (!first) throw new Error('El borrador debe contener el primer día.');
  const duplicate = [...days.slice(0, 6), { ...first, weekday: 1 }];
  expect(validateSchedule('Horario', true, duplicate).success).toBe(false);
  expect(validateSchedule('Horario', true, days).success).toBe(true);
});

it('rechaza comida igual a los límites de la jornada o en orden incorrecto', () => {
  const days = scheduleDraft();
  const first = days[0];
  if (!first) throw new Error('El borrador debe contener el primer día.');
  days[0] = { ...first, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '09:00', mealEndTime: '10:00' };
  expect(validateSchedule('Horario', true, days).success).toBe(false);
  days[0] = { ...days[0], mealStartTime: '15:00', mealEndTime: '14:00' };
  expect(validateSchedule('Horario', true, days).success).toBe(false);
});

it('convierte los días de descanso a null y conserva los tiempos laborales', () => {
  const days = scheduleDraft();
  const first = days[0];
  if (!first) throw new Error('El borrador debe contener el primer día.');
  days[0] = { ...first, isWorkday: true, startTime: '08:30', endTime: '17:15', mealStartTime: '', mealEndTime: '' };
  const result = validateSchedule('Horario', true, days);
  expect(result.success).toBe(true);
  if (result.success) {
    expect(result.data.days[0]).toMatchObject({ weekday: 1, startTime: '08:30', endTime: '17:15', mealStartTime: null, mealEndTime: null });
    expect(result.data.days[1]).toMatchObject({ isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null });
  }
});
