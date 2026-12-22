import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { beforeAll, afterAll, beforeEach, afterEach, expect, it, vi } from 'vitest';
import { scheduleExamples, scheduleVersionSchema } from '@checador/contracts';
import { SettingsPage } from './SettingsPage';
import { getSchedulesPage, getSchedule, getScheduleVersions, getScheduleAssignedEmployees, deactivateSchedule, saveSchedule, scheduleKeys } from '../api/schedules';
import { getZonesPage } from '../api/zones';
import { getCurrentSettings, getProgrammedSettings } from '../api/settings';
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'test-csrf' } }) }));
vi.mock('../api/schedules', async importOriginal => {
  const original = await importOriginal<Record<string, unknown>>();
  return { ...original, getSchedulesPage: vi.fn(), getSchedule: vi.fn(), getScheduleVersions: vi.fn(), getScheduleAssignedEmployees: vi.fn(), deactivateSchedule: vi.fn(), saveSchedule: vi.fn() };
});
vi.mock('../api/zones', async importOriginal => {
  const original = await importOriginal<Record<string, unknown>>();
  return { ...original, getZonesPage: vi.fn() };
});
vi.mock('../api/settings', async importOriginal => {
  const original = await importOriginal<Record<string, unknown>>();
  return { ...original, getCurrentSettings: vi.fn(), getProgrammedSettings: vi.fn() };
});
const version = scheduleVersionSchema.parse({ ...scheduleExamples.weekly, id: '00000000-0000-4000-8000-000000000001', scheduleId: '00000000-0000-4000-8000-000000000002', version: 1, enabled: true, effectiveFromDate: '2026-12-16', recordedAt: '2026-12-16T12:00:00.000Z', actorId: null, contentHash: 'a'.repeat(64) });
const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
});
afterAll(() => {
  for (const [key, value] of [['showModal', originalShow], ['close', originalClose]] as const) {
    if (value) Object.defineProperty(HTMLDialogElement.prototype, key, value); else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});
beforeEach(() => {
  vi.mocked(getSchedulesPage).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(getSchedule).mockResolvedValue({ id: version.scheduleId, createdAt: version.recordedAt, currentVersion: version });
  vi.mocked(getScheduleVersions).mockResolvedValue({ items: [version] });
  vi.mocked(getScheduleAssignedEmployees).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(getZonesPage).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(getCurrentSettings).mockResolvedValue({ at: '2026-12-16T12:00:00.000Z', workforce: null, whatsapp: null });
  vi.mocked(getProgrammedSettings).mockResolvedValue({ workforce: [], whatsapp: [] });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(scheduleKeys.all, []);
  render(<QueryClientProvider client={client}><SettingsPage /></QueryClientProvider>);
  return client;
}
it('muestra vacío y deja las otras pestañas sin consultas ni datos ficticios', async () => {
  mount();
  expect(await screen.findByText(/todavía no tiene configuración inicial/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Zonas autorizadas' }));
  expect(await screen.findByText('No hay zonas registradas en esta página.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Horarios laborales' }));
  expect(await screen.findByText('No hay horarios registrados en esta página.')).toBeInTheDocument();
  expect(getSchedulesPage).toHaveBeenCalledTimes(1);
});
it('crea un horario e invalida el catálogo compartido de usuarios', async () => {
  vi.mocked(saveSchedule).mockResolvedValue(version);
  const client = mount();
  fireEvent.click(screen.getByRole('tab', { name: 'Horarios laborales' }));
  await screen.findByText('No hay horarios registrados en esta página.');
  fireEvent.click(screen.getByRole('button', { name: 'Agregar nuevo horario' }));
  fireEvent.change(screen.getByLabelText('Nombre del horario'), { target: { value: 'Oficina' } });
  fireEvent.click(screen.getByLabelText(/Lunes: día/));
  fireEvent.change(screen.getByLabelText('Entrada Lunes'), { target: { value: '09:00' } });
  fireEvent.change(screen.getByLabelText('Salida Lunes'), { target: { value: '18:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear horario' }));
  expect(await screen.findByText(/Horario guardado: versión 1/)).toHaveTextContent(version.effectiveFromDate);
  expect(saveSchedule).toHaveBeenCalledWith(null, expect.objectContaining({ name: 'Oficina', enabled: true }), 'test-csrf');
  expect(client.getQueryState(scheduleKeys.all)?.isInvalidated).toBe(true);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('consulta versiones programadas y conserva el modal ante conflicto', async () => {
  vi.mocked(getSchedulesPage).mockResolvedValue({ items: [{ id: version.scheduleId, createdAt: version.recordedAt, currentVersion: version }], page: 1, pageSize: 10, total: 1 });
  const programmedVersion = { ...version, id: '00000000-0000-4000-8000-000000000003', version: 2, effectiveFromDate: '2026-12-17', name: 'Programado' };
  vi.mocked(getSchedule).mockResolvedValue({ id: version.scheduleId, createdAt: version.recordedAt, currentVersion: programmedVersion });
  vi.mocked(getScheduleVersions).mockResolvedValue({ items: [programmedVersion, version] });
  vi.mocked(deactivateSchedule).mockRejectedValue(new Error('conflict'));
  vi.mocked(saveSchedule).mockRejectedValue(new Error('conflict'));
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'Horarios laborales' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Editar horario: Oficina' }));
  expect(await screen.findByLabelText('Nombre del horario')).toHaveValue('Programado');
  fireEvent.click(screen.getByRole('switch', { name: 'Horario habilitado' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar horario' }));
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar horario' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await waitFor(() => expect(deactivateSchedule).toHaveBeenCalledWith(version.scheduleId, 'test-csrf'));
});
it('pagina en servidor sin descargar todo el catálogo', async () => {
  vi.mocked(getSchedulesPage).mockResolvedValue({ items: [{ id: version.scheduleId, createdAt: version.recordedAt, currentVersion: version }], page: 1, pageSize: 10, total: 11 });
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'Horarios laborales' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Página siguiente' }));
  await waitFor(() => expect(getSchedulesPage).toHaveBeenCalledWith(2));
});
