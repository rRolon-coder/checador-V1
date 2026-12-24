import { expect, ids, mockSettings, test } from './fixtures';

test('presenta el horario vigente con días laborales, descanso y comida', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Horarios laborales' }).click();
  const card = page.getByRole('article').filter({ hasText: 'Horario central' });
  await expect(card).toContainText('Lunes');
  await expect(card).toContainText('09:00–18:00 · comida 14:00–15:00');
  await expect(card).toContainText('Sábado');
  await expect(card).toContainText('Descanso');
  await expect(card).toContainText('2030-01-01');
  await card.getByRole('button', { name: 'Editar horario: Horario central' }).click();
  const dialog = page.getByRole('dialog', { name: 'Horario central' });
  await expect(dialog).toBeVisible();
  await dialog.getByText(/Ver versiones registradas/).click();
  await expect(dialog.getByText(/Versión 2 · Desde 2030-01-01/)).toBeVisible();
  await expect(dialog.getByText(/Versión 1 · Desde 2029-12-01/)).toBeVisible();
  expect(ids.schedule).toBeTruthy();
});

test('muestra el estado sin trabajadores asignados en el detalle del horario', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Horarios laborales' }).click();
  await page.getByRole('button', { name: 'Editar horario: Horario central' }).click();
  const dialog = page.getByRole('dialog', { name: 'Horario central' });
  await dialog.getByText('Ver trabajadores').click();
  await expect(dialog.getByText('No hay trabajadores asignados a este horario.')).toBeVisible();
});
