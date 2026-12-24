import { expect, mockUserManagement, test } from '../users/fixtures';

test('CustomSelect expone estados ARIA y permite seleccionar una opción con teclado', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  await page.goto('/admin/users');

  const roleSelect = page.locator('label.users-select').filter({ hasText: 'Filtrar por rol' }).getByRole('combobox');
  await expect(roleSelect).toHaveAttribute('aria-expanded', 'false');
  await roleSelect.press('Enter');
  await expect(roleSelect).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Auditor', exact: true })).toBeVisible();
  await roleSelect.press('ArrowDown');
  await expect(roleSelect).toHaveAttribute('aria-activedescendant', /-option-\d+$/);
  await roleSelect.press('Escape');
  await expect(roleSelect).toHaveAttribute('aria-expanded', 'false');
  await expect(roleSelect).toBeFocused();
});
