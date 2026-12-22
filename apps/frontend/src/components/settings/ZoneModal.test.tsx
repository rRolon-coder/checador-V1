import { zoneSchema, zoneVersionSchema, type ZoneVersion } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../api/client';
import type * as ZonesApi from '../../api/zones';
import { deactivateZone, getZone, getZoneVersions, saveZone } from '../../api/zones';
import { ZoneModal } from './ZoneModal';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'a'.repeat(64) } }) }));
vi.mock('../../api/zones', async importOriginal => ({
  ...await importOriginal<typeof ZonesApi>(), getZone: vi.fn(), getZoneVersions: vi.fn(), saveZone: vi.fn(), deactivateZone: vi.fn(),
}));

const current = zoneVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000821', zoneId: '00000000-0000-4000-8000-000000000822', version: 2,
  name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75', enabled: true,
  effectiveFrom: '2020-01-16T06:00:00.000Z', recordedAt: '2020-01-15T18:00:00.000Z', actorId: null, contentHash: 'd'.repeat(64),
});
const previous = { ...current, id: '00000000-0000-4000-8000-000000000823', version: 1, effectiveFrom: '2020-01-10T06:00:00.000Z', name: 'Oficina anterior', latitude: '19.4', longitude: '-99.2', radiusMeters: '50' };
const savedVersion = { ...current, id: '00000000-0000-4000-8000-000000000824', version: 3, effectiveFrom: '2030-01-20T06:00:00.000Z', name: 'Sucursal norte', latitude: '19.5', radiusMeters: '50' };
const disabledVersion = { ...current, id: '00000000-0000-4000-8000-000000000825', version: 3, effectiveFrom: '2030-01-20T06:00:00.000Z', enabled: false };
const zone = zoneSchema.parse({ id: current.zoneId, createdAt: current.recordedAt, currentVersion: current });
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
  vi.mocked(getZone).mockResolvedValue(zone);
  vi.mocked(getZoneVersions).mockResolvedValue({ items: [current, previous] });
  vi.mocked(saveZone).mockResolvedValue(current);
  vi.mocked(deactivateZone).mockResolvedValue(disabledVersion);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); });

function mount(onSaved: (version: ZoneVersion) => void = vi.fn(), onClose: () => void = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><ZoneModal id={current.zoneId} initial={current} onClose={onClose} onSaved={onSaved} /></QueryClientProvider>);
  return client;
}

it('carga los datos reales de la zona y muestra su historial con estados', async () => {
  mount();
  expect(await screen.findByRole('dialog', { name: 'Editar zona' })).toBeInTheDocument();
  expect(await screen.findByLabelText('Nombre de la zona')).toHaveValue('Oficina central');
  fireEvent.click(screen.getByText('Historial de versiones'));
  const currentArticle = screen.getByRole('heading', { name: /Versión 2 · Vigente/ }).closest('article');
  const previousArticle = screen.getByRole('heading', { name: /Versión 1 · Anterior/ }).closest('article');
  if (!currentArticle || !previousArticle) throw new Error('No se encontraron los artículos de historial de la zona.');
  expect(within(currentArticle).getByText('19.432608, -99.133209')).toBeInTheDocument();
  expect(within(currentArticle).getByText('75 metros')).toBeInTheDocument();
  expect(within(previousArticle).getByText('19.4, -99.2')).toBeInTheDocument();
  expect(within(previousArticle).getByText('50 metros')).toBeInTheDocument();
});

it('crea una nueva versión con los campos editados, employee-independent id y CSRF', async () => {
  const onSaved = vi.fn<(version: ZoneVersion) => void>();
  vi.mocked(saveZone).mockResolvedValue(savedVersion);
  mount(onSaved);
  await screen.findByLabelText('Nombre de la zona');
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Sucursal norte' } });
  fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '19.5' } });
  fireEvent.change(screen.getByLabelText('Radio permitido en metros'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(saveZone).toHaveBeenCalledWith(current.zoneId, {
    name: 'Sucursal norte', description: 'Acceso principal', latitude: '19.5', longitude: '-99.133209', radiusMeters: '50', enabled: true,
  }, 'a'.repeat(64)));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onSaved.mock.calls[0]?.[0]).toEqual(savedVersion);
});

it('rechaza coordenadas inválidas sin escribir y mantiene abierto el modal', async () => {
  mount();
  await screen.findByLabelText('Nombre de la zona');
  fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '180' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('La latitud debe estar entre -90 y 90');
  expect(saveZone).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Editar zona' })).toBeInTheDocument();
});

it('conserva los datos editados cuando el backend rechaza una nueva versión', async () => {
  vi.mocked(saveZone).mockRejectedValue(new ApiClientError(409, { code: 'ZONE_CONFLICT', message: 'conflicto', requestId: 'zone-test' }));
  mount();
  await screen.findByLabelText('Nombre de la zona');
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Zona en conflicto' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('conflicto');
  expect(screen.getByLabelText('Nombre de la zona')).toHaveValue('Zona en conflicto');
  expect(screen.queryByText(/Zona guardada/)).not.toBeInTheDocument();
});

it('pide confirmación antes de deshabilitar y usa el endpoint de estado', async () => {
  const onSaved = vi.fn<(version: ZoneVersion) => void>();
  mount(onSaved);
  await screen.findByRole('switch', { name: 'Zona habilitada' });
  fireEvent.click(screen.getByRole('switch', { name: 'Zona habilitada' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByRole('dialog', { name: 'Desactivar zona' })).toBeInTheDocument();
  expect(saveZone).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar zona' }));
  await waitFor(() => expect(deactivateZone).toHaveBeenCalledWith(current.zoneId, 'a'.repeat(64)));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onSaved.mock.calls[0]?.[0]).toEqual(disabledVersion);
});

it('permite cancelar sin persistir cambios', async () => {
  const onClose = vi.fn();
  mount(undefined, onClose);
  await screen.findByLabelText('Nombre de la zona');
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Cambio local' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(saveZone).not.toHaveBeenCalled();
});
