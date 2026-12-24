import { expect, mockSettings, scheduleCurrent, test } from './fixtures';
import type { Page } from '@playwright/test';

async function openNewSchedule(page: Page) {
  await page.getByRole('tab', { name: 'Horarios laborales' }).click();
  await page.getByRole('button', { name: 'Agregar nuevo horario' }).click();
  return page.getByRole('dialog', { name: 'Nuevo horario' });
}

test('previsualiza y crea un horario con siete días y descansos nulos', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let previewBody: unknown;
  let saveBody: unknown;
  let csrf = '';
  apiMocks.set('POST /api/schedules/preview', async route => {
    previewBody = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ workdayCount: 5, restDayCount: 2, restWeekdays: [6, 7], weeklyGrossMinutes: 2700, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 2640, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: true }) });
  });
  apiMocks.set('POST /api/schedules', async route => {
    saveBody = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(scheduleCurrent) });
  });
  await page.goto('/admin/settings');
  const dialog = await openNewSchedule(page);
  await dialog.getByLabel('Nombre del horario').fill('Horario nuevo');
  await dialog.getByRole('button', { name: 'Lunes: día de descanso' }).click();
  await dialog.getByLabel('Entrada Lunes').fill('08:00');
  await dialog.getByLabel('Salida Lunes').fill('17:00');
  await dialog.getByLabel('Inicio de comida Lunes').fill('13:00');
  await dialog.getByLabel('Fin de comida Lunes').fill('14:00');
  await dialog.getByRole('button', { name: 'Previsualizar semana' }).click();
  await expect(dialog.getByRole('heading', { name: 'Resumen semanal' })).toBeVisible();
  expect(previewBody).toEqual(expect.objectContaining({ name: 'Horario nuevo', days: expect.arrayContaining([{ weekday: 6, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null }]) }));
  await dialog.getByRole('button', { name: 'Crear horario' }).click();
  await expect(page.getByRole('status')).toContainText('Horario guardado');
  expect(saveBody).toMatchObject({ name: 'Horario nuevo' });
  expect(saveBody && typeof saveBody === 'object' && 'days' in saveBody && Array.isArray(saveBody.days) ? saveBody.days : []).toHaveLength(7);
  expect(csrf).toBe('a'.repeat(64));
});

test('rechaza una comida fuera de la jornada sin solicitar creación', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let writes = 0;
  apiMocks.set('POST /api/schedules', async route => { writes += 1; await route.fulfill({ status: 500 }); });
  await page.goto('/admin/settings');
  const dialog = await openNewSchedule(page);
  await dialog.getByLabel('Nombre del horario').fill('Horario inválido');
  await dialog.getByRole('button', { name: 'Lunes: día de descanso' }).click();
  await dialog.getByLabel('Entrada Lunes').fill('09:00');
  await dialog.getByLabel('Salida Lunes').fill('18:00');
  await dialog.getByLabel('Inicio de comida Lunes').fill('18:00');
  await dialog.getByLabel('Fin de comida Lunes').fill('19:00');
  await dialog.getByRole('button', { name: 'Crear horario' }).click();
  await expect(dialog.getByRole('alert')).toContainText('comida');
  expect(writes).toBe(0);
});
