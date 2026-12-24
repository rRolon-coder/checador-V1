import { allowLocation, ids, makePersonalState, mockEmployeeAttendance } from '../attendance/fixtures';
import { expect, test } from '../auth/fixtures';

test('abre el diálogo de salida temporal con foco en el motivo y cancela sin escribir', async ({ page, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT'],
      serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  await allowLocation(page.context());
  await page.goto('/employee');
  const openButton = page.getByRole('button', { name: 'Registrar salida temporal', exact: true });
  await openButton.focus();
  await openButton.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Motivo')).toBeFocused();
  await dialog.getByLabel('Motivo').fill('No debe registrarse');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(fixture.movementRequests).toHaveLength(0);
});
