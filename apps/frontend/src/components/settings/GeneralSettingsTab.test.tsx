import { rateSchema, settingsSnapshotSchema, workforceSettingsVersionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../api/client';
import type * as SettingsApi from '../../api/settings';
import { getCurrentSettings, getOvertimeRate, getOvertimeRateHistory, getProgrammedSettings, getSettingsHistory, initializeSettings, saveOvertimeRate, saveWorkforceSettings } from '../../api/settings';
import { GeneralSettingsTab } from './GeneralSettingsTab';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'a'.repeat(64) } }) }));
vi.mock('../../api/settings', async importOriginal => ({
  ...await importOriginal<typeof SettingsApi>(), getCurrentSettings: vi.fn(), getProgrammedSettings: vi.fn(), getSettingsHistory: vi.fn(), initializeSettings: vi.fn(),
  getOvertimeRate: vi.fn(), getOvertimeRateHistory: vi.fn(), saveWorkforceSettings: vi.fn(), saveOvertimeRate: vi.fn(),
}));

const workforce = workforceSettingsVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000711', version: 2, effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T18:00:00.000Z', actorId: null, contentHash: 'b'.repeat(64),
  entryLateMinutes: 10, exitEarlyMinutes: 5, cutoffGraceMinutes: 30, mealReturnToleranceMinutes: 0, weeklyOrdinaryLimitMinutes: 2400,
  weeklyOvertimeLimitMinutes: 480, overtimeStartWindowMinutes: 15, overtimeAvailableReminderMinutes: 10, overtimeLimitReminderMinutes: 10,
  overtimeAvailableReminderEnabled: true, overtimeLimitReminderEnabled: false, mealStartReminderEnabled: true, mealReturnReminderEnabled: true,
  checkOutReminderEnabled: false, mealReturnReminderMinutes: 5, checkOutReminderMinutes: 10,
});
const snapshot = settingsSnapshotSchema.parse({ at: '2030-01-15T18:00:00.000Z', workforce, whatsapp: null });
const rate = rateSchema.parse({ id: '00000000-0000-4000-8000-000000000712', currency: 'MXN', hourlyRate: '125.50', effectiveFromDate: '2030-01-16' });
const programmed = { ...workforce, id: '00000000-0000-4000-8000-000000000713', version: 3, effectiveFromDate: '2030-01-20' };
type SettingsHistory = Awaited<ReturnType<typeof getSettingsHistory>>;
const emptyHistory: SettingsHistory = { workforce: [], whatsapp: [] };
const history: SettingsHistory = { workforce: [programmed, workforce], whatsapp: [] };
const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } });
});
afterAll(() => {
  for (const [method, original] of [['showModal', originalShow], ['close', originalClose]] as const) {
    if (original) Object.defineProperty(HTMLDialogElement.prototype, method, original); else Reflect.deleteProperty(HTMLDialogElement.prototype, method);
  }
});

async function mount(current = snapshot, scheduled: SettingsHistory = emptyHistory) {
  vi.mocked(getCurrentSettings).mockResolvedValue(current);
  vi.mocked(getProgrammedSettings).mockResolvedValue(scheduled);
  vi.mocked(getOvertimeRate).mockResolvedValue(rate);
  vi.mocked(getOvertimeRateHistory).mockResolvedValue([rate]);
  vi.mocked(getSettingsHistory).mockResolvedValue(history);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><GeneralSettingsTab /></QueryClientProvider>);
  if (current.workforce) {
    await screen.findByLabelText(/Tolerancia de entrada tardía/);
    await waitFor(() => expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('125.50'));
  } else {
    await screen.findByText(/todavía no tiene configuración inicial/);
  }
  return client;
}

beforeEach(() => {
  vi.mocked(initializeSettings).mockResolvedValue(snapshot);
  vi.mocked(saveWorkforceSettings).mockResolvedValue(workforce);
  vi.mocked(saveOvertimeRate).mockResolvedValue(rate);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); });

it('carga configuración vigente, muestra la programada y convierte minutos a horas', async () => {
  await mount(snapshot, { workforce: [programmed], whatsapp: [] });
  expect(await screen.findByText(/La versión 3 de las reglas laborales entrará en vigor/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Horas ordinarias semanales/)).toHaveValue(40);
  expect(screen.getAllByLabelText(/Minutos adicionales/)[0]).toHaveValue(0);
  expect(screen.getByLabelText(/Horas extra semanales/)).toHaveValue(8);
  expect(screen.getByText('4 horas')).toBeInTheDocument();
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('125.50');
});

it('permite inicializar una instalación sin configuración sin inventar valores', async () => {
  const empty = settingsSnapshotSchema.parse({ at: '2030-01-15T18:00:00.000Z', workforce: null, whatsapp: null });
  await mount(empty);
  expect(await screen.findByText(/todavía no tiene configuración inicial/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Inicializar configuración' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Inicializar configuración' }));
  await waitFor(() => expect(initializeSettings).toHaveBeenCalledWith('a'.repeat(64)));
  expect(await screen.findByRole('status')).toHaveTextContent('Configuración inicial creada correctamente');
});

it('guarda la configuración laboral convertida y envía null para Sin límite semanal', async () => {
  await mount();
  const noLimit = screen.getByLabelText(/Sin límite semanal de horas extra/);
  fireEvent.click(noLimit);
  fireEvent.change(screen.getByLabelText(/Tolerancia de entrada tardía/), { target: { value: '15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar cambios' }));
  await waitFor(() => expect(saveWorkforceSettings).toHaveBeenCalledTimes(1));
  expect(saveWorkforceSettings).toHaveBeenCalledWith(expect.objectContaining({ entryLateMinutes: 15, weeklyOrdinaryLimitMinutes: 2400, weeklyOvertimeLimitMinutes: null }), 'a'.repeat(64));
  const status = await screen.findByText('Configuración guardada. La versión 2 entrará en vigor el 2030-01-16.');
  expect(status).toHaveAttribute('role', 'status');
});

it('restablece cambios locales sin escribir y mantiene independiente la tarifa', async () => {
  await mount();
  fireEvent.change(screen.getByLabelText(/Tolerancia de entrada tardía/), { target: { value: '55' } });
  fireEvent.change(screen.getByLabelText(/Importe por hora/), { target: { value: '150.00' } });
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.00');
  fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
  expect(screen.getByLabelText(/Tolerancia de entrada tardía/)).toHaveValue(10);
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.00');
  expect(saveWorkforceSettings).not.toHaveBeenCalled();
  expect(saveOvertimeRate).not.toHaveBeenCalled();
});

it('guarda una tarifa sin enviar cambios laborales y conserva los centavos', async () => {
  await mount();
  fireEvent.change(screen.getByLabelText(/Importe por hora/), { target: { value: '150.25' } });
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.25');
  fireEvent.blur(screen.getByLabelText(/Importe por hora/));
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.25');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar tarifa' }));
  await waitFor(() => expect(saveOvertimeRate).toHaveBeenCalledWith({ currency: 'MXN', hourlyRate: '150.25' }, 'a'.repeat(64)));
  expect(saveWorkforceSettings).not.toHaveBeenCalled();
  expect(await screen.findByText(/Tarifa guardada/)).toBeInTheDocument();
});

it('rechaza importes vacíos o no positivos sin solicitar al backend', async () => {
  await mount();
  fireEvent.change(screen.getByLabelText(/Importe por hora/), { target: { value: '0.00' } });
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('0.00');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar tarifa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('La tarifa debe ser positiva');
  expect(saveOvertimeRate).not.toHaveBeenCalled();
});

it('conserva la tarifa editada y muestra el conflicto sin confirmar éxito', async () => {
  vi.mocked(saveOvertimeRate).mockRejectedValue(new ApiClientError(409, { code: 'RATE_CONFLICT', message: 'conflicto', requestId: 'settings-test' }));
  await mount();
  fireEvent.change(screen.getByLabelText(/Importe por hora/), { target: { value: '150.25' } });
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.25');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar tarifa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una tarifa para esa vigencia');
  expect(screen.getByLabelText(/Importe por hora/)).toHaveValue('150.25');
  expect(screen.queryByText(/Tarifa guardada/)).not.toBeInTheDocument();
});

it('conserva cambios laborales ante un conflicto de versión y no muestra éxito', async () => {
  vi.mocked(saveWorkforceSettings).mockRejectedValue(new ApiClientError(409, { code: 'SETTINGS_VERSION_CONFLICT', message: 'conflicto', requestId: 'settings-test' }));
  await mount();
  fireEvent.change(screen.getByLabelText(/Tolerancia de entrada tardía/), { target: { value: '25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar cambios' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una configuración para esa vigencia');
  expect(screen.getByLabelText(/Tolerancia de entrada tardía/)).toHaveValue(25);
  expect(screen.queryByText(/Configuración guardada/)).not.toBeInTheDocument();
});

it('abre el historial de configuración y presenta versiones vigentes y programadas', async () => {
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Historial de configuración' }));
  const dialog = await screen.findByRole('dialog', { name: 'Historial de configuración' });
  expect(await within(dialog).findByText(/Versión 2/)).toBeInTheDocument();
  expect(within(dialog).getByText(/Versión 3/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar historial' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('abre y cierra el historial de tarifas sin mezclarlo con el historial laboral', async () => {
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Historial de tarifas' }));
  expect(await screen.findByText('MXN 125.50')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ocultar historial de tarifas' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar historial de tarifas' }));
  expect(screen.queryByText('MXN 125.50')).not.toBeInTheDocument();
});
