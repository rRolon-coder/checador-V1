import { scheduleSchema, scheduleVersionSchema, type ScheduleVersion } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type * as SchedulesApi from '../../api/schedules';
import { ApiClientError } from '../../api/client';
import { deactivateSchedule, getSchedule, getScheduleAssignedEmployees, getScheduleVersions, previewSchedule, saveSchedule, scheduleKeys } from '../../api/schedules';
import { ScheduleModal } from './ScheduleModal';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'a'.repeat(64) } }) }));
vi.mock('../../api/schedules', async importOriginal => ({
  ...await importOriginal<typeof SchedulesApi>(), getSchedule: vi.fn(), getScheduleVersions: vi.fn(), getScheduleAssignedEmployees: vi.fn(), saveSchedule: vi.fn(), previewSchedule: vi.fn(), deactivateSchedule: vi.fn(),
}));

const days = [
  { weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '14:00', mealEndTime: '15:00' },
  { weekday: 2, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
  { weekday: 3, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  { weekday: 4, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  { weekday: 5, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  { weekday: 6, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  { weekday: 7, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
] as const;
const current = scheduleVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000921', scheduleId: '00000000-0000-4000-8000-000000000922', version: 2,
  name: 'Horario vigente', enabled: true, effectiveFromDate: '2020-01-16', recordedAt: '2020-01-15T18:00:00.000Z', actorId: null,
  contentHash: 'd'.repeat(64), days,
});
const previous = scheduleVersionSchema.parse({ ...current, id: '00000000-0000-4000-8000-000000000923', version: 1, name: 'Horario anterior', effectiveFromDate: '2020-01-10', days: days.map(day => day.weekday === 1 ? { ...day, startTime: '08:00', endTime: '17:00', mealStartTime: null, mealEndTime: null } : day) });
const schedule = scheduleSchema.parse({ id: current.scheduleId, createdAt: current.recordedAt, currentVersion: current });
const savedVersion = scheduleVersionSchema.parse({ ...current, id: '00000000-0000-4000-8000-000000000924', version: 3, name: 'Horario nuevo', effectiveFromDate: '2030-01-20', days: days.map(day => day.weekday === 1 ? { ...day, startTime: '08:30', endTime: '17:30' } : day) });
const summary = { workdayCount: 2, restDayCount: 5, restWeekdays: [3, 4, 5, 6, 7], weeklyGrossMinutes: 1020, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 960, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: false };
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
beforeEach(() => {
  vi.mocked(getSchedule).mockResolvedValue(schedule);
  vi.mocked(getScheduleVersions).mockResolvedValue({ items: [current, previous] });
  vi.mocked(getScheduleAssignedEmployees).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
  vi.mocked(saveSchedule).mockResolvedValue(savedVersion);
  vi.mocked(previewSchedule).mockResolvedValue(summary);
  vi.mocked(deactivateSchedule).mockResolvedValue({ ...savedVersion, enabled: false });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); });

function mount(id: string | null = null, onSaved: (version: ScheduleVersion) => void = vi.fn(), onClose: () => void = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><ScheduleModal id={id} onSaved={onSaved} onClose={onClose} /></QueryClientProvider>);
  return client;
}

function fillMonday() {
  fireEvent.change(screen.getByLabelText('Nombre del horario'), { target: { value: 'Horario nuevo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lunes: día de descanso' }));
  fireEvent.change(screen.getByLabelText('Entrada Lunes'), { target: { value: '08:30' } });
  fireEvent.change(screen.getByLabelText('Salida Lunes'), { target: { value: '17:30' } });
}

it('carga la versión vigente y separa los datos del historial', async () => {
  mount(current.scheduleId);
  expect(await screen.findByRole('dialog', { name: 'Horario vigente' })).toBeInTheDocument();
  expect(await screen.findByLabelText('Nombre del horario')).toHaveValue('Horario vigente');
  fireEvent.click(screen.getByText(/Ver versiones registradas/));
  expect(screen.getByText(/Versión 2 · Desde 2020-01-16/)).toBeInTheDocument();
  expect(screen.getByText(/Versión 1 · Desde 2020-01-10/)).toBeInTheDocument();
  expect(screen.getByText('Lunes: 09:00–18:00 · comida 14:00–15:00')).toBeInTheDocument();
  expect(screen.getByText('Lunes: 08:00–17:00')).toBeInTheDocument();
});

it('solicita la vista previa con el payload del formulario y CSRF', async () => {
  mount();
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  fireEvent.click(screen.getByRole('button', { name: 'Previsualizar semana' }));
  await waitFor(() => expect(previewSchedule).toHaveBeenCalledWith(expect.objectContaining({ name: 'Horario nuevo' }), 'a'.repeat(64), false));
  expect(await screen.findByRole('heading', { name: 'Resumen semanal' })).toBeInTheDocument();
  expect(screen.getByText('17 h 00 min')).toBeInTheDocument();
  expect(screen.getByText('El horario está dentro del límite semanal vigente.')).toBeInTheDocument();
});

it.each([
  { label: 'exactamente el límite', weeklyGrossMinutes: 2460, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 2400, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: false, message: 'dentro del límite', gross: '41 h 00 min', meal: '1 h 00 min', ordinary: '40 h 00 min', limit: '40 h 00 min' },
  { label: 'por encima del límite', weeklyGrossMinutes: 2520, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 2460, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: true, message: 'excede el límite', gross: '42 h 00 min', meal: '1 h 00 min', ordinary: '41 h 00 min', limit: '40 h 00 min' },
])('muestra el resultado de la vista previa cuando las horas ordinarias están $label', async ({ weeklyGrossMinutes, weeklyMealMinutes, weeklyOrdinaryMinutes, weeklyLimitMinutes, exceedsWeeklyLimit, message, gross, meal, ordinary, limit }) => {
  vi.mocked(previewSchedule).mockResolvedValue({
    ...summary,
    weeklyGrossMinutes,
    weeklyMealMinutes,
    weeklyOrdinaryMinutes,
    weeklyLimitMinutes,
    exceedsWeeklyLimit,
  });
  mount();
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  fireEvent.click(screen.getByRole('button', { name: 'Previsualizar semana' }));
  expect(await screen.findByRole(exceedsWeeklyLimit ? 'alert' : 'status')).toHaveTextContent(message);
  const weeklySummary = screen.getByRole('region', { name: 'Resumen semanal' });
  const metricValue = (label: string) => {
    const metric = within(weeklySummary).getByText(label).parentElement;
    if (!metric) throw new Error(`No se encontró la métrica ${label}.`);
    return within(metric).getByText(/h \d{2} min/);
  };
  expect(metricValue('Horas brutas')).toHaveTextContent(gross);
  expect(metricValue('Tiempo de comida')).toHaveTextContent(meal);
  expect(metricValue('Horas ordinarias')).toHaveTextContent(ordinary);
  expect(metricValue('Límite semanal vigente')).toHaveTextContent(limit);
});

it('conserva el formulario y recupera la vista previa después de un error del backend', async () => {
  vi.mocked(previewSchedule)
    .mockRejectedValueOnce(new ApiClientError(503, { code: 'UNEXPECTED_RESPONSE', message: 'Servicio no disponible', requestId: 'schedule-preview-test' }))
    .mockResolvedValueOnce(summary);
  mount();
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  fireEvent.click(screen.getByRole('button', { name: 'Previsualizar semana' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible');
  expect(screen.getByLabelText('Nombre del horario')).toHaveValue('Horario nuevo');
  expect(screen.queryByText('17 h 00 min')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Previsualizar semana' }));
  expect(await screen.findByRole('heading', { name: 'Resumen semanal' })).toBeInTheDocument();
  expect(screen.getByText('17 h 00 min')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(previewSchedule).toHaveBeenCalledTimes(2);
});

it('crea un horario con días de descanso y cierra sólo mediante el callback de éxito', async () => {
  const onSaved = vi.fn<(version: ScheduleVersion) => void>();
  mount(null, onSaved);
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  fireEvent.click(screen.getByRole('button', { name: 'Crear horario' }));
  await waitFor(() => expect(saveSchedule).toHaveBeenCalledWith(null, expect.objectContaining({ name: 'Horario nuevo', enabled: true }), 'a'.repeat(64)));
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(onSaved.mock.calls[0]?.[0]).toEqual(savedVersion);
});

it('rechaza una comida fuera de la jornada sin solicitar guardado', async () => {
  mount();
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  fireEvent.change(screen.getByLabelText('Inicio de comida Lunes'), { target: { value: '18:00' } });
  fireEvent.change(screen.getByLabelText('Fin de comida Lunes'), { target: { value: '19:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear horario' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ambas horas de comida deben estar completas y dentro de la jornada laboral');
  expect(saveSchedule).not.toHaveBeenCalled();
});

it('bloquea dos guardados simultáneos y libera el flujo después de resolver', async () => {
  let resolveSave: ((version: ScheduleVersion) => void) | undefined;
  const pendingSave = new Promise<ScheduleVersion>(resolve => { resolveSave = resolve; });
  vi.mocked(saveSchedule).mockReturnValue(pendingSave);
  const onSaved = vi.fn<(version: ScheduleVersion) => void>();
  mount(null, onSaved);
  await screen.findByRole('dialog', { name: 'Nuevo horario' });
  fillMonday();
  const createButton = screen.getByRole('button', { name: 'Crear horario' });
  fireEvent.click(createButton);
  fireEvent.click(createButton);

  await waitFor(() => expect(saveSchedule).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
  expect(onSaved).not.toHaveBeenCalled();

  if (!resolveSave) {
    throw new Error('La mutación de guardado no expuso su resolución diferida');
  }
  resolveSave(savedVersion);

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(saveSchedule).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Crear horario' })).toBeEnabled());
});

it('conserva el formulario cuando el backend rechaza una nueva versión', async () => {
  vi.mocked(saveSchedule).mockRejectedValue(new Error('conflicto de versión'));
  mount(current.scheduleId);
  await screen.findByLabelText('Nombre del horario');
  fireEvent.change(screen.getByLabelText('Nombre del horario'), { target: { value: 'Edición conservada' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar horario' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible confirmar la operación');
  expect(screen.getByLabelText('Nombre del horario')).toHaveValue('Edición conservada');
  expect(screen.queryByText(/Horario guardado/)).not.toBeInTheDocument();
});

it('permite cancelar sin escribir y conserva la consulta de trabajadores asignados', async () => {
  const onClose = vi.fn();
  mount(current.scheduleId, vi.fn(), onClose);
  await screen.findByLabelText('Nombre del horario');
  expect(getScheduleAssignedEmployees).toHaveBeenCalledWith(current.scheduleId, 1);
  fireEvent.click(screen.getByText(/Ver trabajadores/));
  expect(await screen.findByText('No hay trabajadores asignados a este horario.')).toBeInTheDocument();
  expect(getScheduleAssignedEmployees).toHaveBeenCalledWith(current.scheduleId, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(saveSchedule).not.toHaveBeenCalled();
});

it('muestra trabajadores asignados y pagina sin mezclar resultados', async () => {
  vi.mocked(getScheduleAssignedEmployees).mockImplementation(async (_id, page = 1) => page === 1
    ? { items: [{ employeeId: '00000000-0000-4000-8000-000000000931', employeeNumber: 'EMP-031', fullName: 'Ana López', assignmentId: '00000000-0000-4000-8000-000000000941' }], page: 1, pageSize: 1, total: 2 }
    : { items: [{ employeeId: '00000000-0000-4000-8000-000000000932', employeeNumber: 'EMP-032', fullName: 'Bruno Díaz', assignmentId: '00000000-0000-4000-8000-000000000942' }], page: 2, pageSize: 1, total: 2 });
  mount(current.scheduleId);
  await screen.findByLabelText('Nombre del horario');
  fireEvent.click(screen.getByText('Ver trabajadores'));
  expect(await screen.findByText('Ana López')).toBeInTheDocument();
  expect(screen.queryByText('Bruno Díaz')).not.toBeInTheDocument();
  expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  expect(await screen.findByText('Bruno Díaz')).toBeInTheDocument();
  expect(screen.queryByText('Ana López')).not.toBeInTheDocument();
  expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
  expect(getScheduleAssignedEmployees).toHaveBeenCalledWith(current.scheduleId, 2);
});

it('invalida catálogo y consultas relacionadas después de crear una versión', async () => {
  const client = mount(current.scheduleId);
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await screen.findByLabelText('Nombre del horario');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar horario' }));
  await waitFor(() => expect(saveSchedule).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(3));
  const keys: Array<readonly unknown[]> = [];
  for (const call of invalidate.mock.calls) {
    const filter = call[0];
    if (!filter?.queryKey) throw new Error('La invalidación no especificó una query key.');
    keys.push(filter.queryKey);
  }
  expect(keys).toEqual([scheduleKeys.all, ['employees'], ['users', 'attendance']]);
});

it('invalida detalle, historial y asignaciones al deshabilitar sin eliminar el horario', async () => {
  const onSaved = vi.fn<(version: ScheduleVersion) => void>();
  const client = mount(current.scheduleId, onSaved);
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await screen.findByLabelText('Nombre del horario');
  fireEvent.click(screen.getByRole('switch', { name: 'Horario habilitado' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar horario' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Desactivar horario' }));
  await waitFor(() => expect(deactivateSchedule).toHaveBeenCalledWith(current.scheduleId, 'a'.repeat(64)));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(saveSchedule).not.toHaveBeenCalled();
  const keys: Array<readonly unknown[]> = [];
  for (const call of invalidate.mock.calls) {
    const filter = call[0];
    if (!filter?.queryKey) throw new Error('La invalidación no especificó una query key.');
    keys.push(filter.queryKey);
  }
  expect(keys).toEqual([
    scheduleKeys.all,
    scheduleKeys.detail(current.scheduleId),
    scheduleKeys.versions(current.scheduleId),
    scheduleKeys.assigned(current.scheduleId),
    ['employees'],
  ]);
});
