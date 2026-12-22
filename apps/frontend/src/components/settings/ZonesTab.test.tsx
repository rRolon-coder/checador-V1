import { zoneSchema, zoneVersionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type * as ZonesApi from '../../api/zones';
import { deactivateZone, getZone, getZoneVersions, getZonesPage, saveZone } from '../../api/zones';
import { ZonesTab } from './ZonesTab';

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ session: { csrfToken: 'a'.repeat(64) } }) }));
vi.mock('../../api/zones', async importOriginal => ({
  ...await importOriginal<typeof ZonesApi>(), getZonesPage: vi.fn(), getZone: vi.fn(), getZoneVersions: vi.fn(), saveZone: vi.fn(), deactivateZone: vi.fn(),
}));

const version = zoneVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000811', zoneId: '00000000-0000-4000-8000-000000000812', version: 1,
  name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75',
  enabled: true, effectiveFrom: '2030-01-16T06:00:00.000Z', recordedAt: '2030-01-15T18:00:00.000Z', actorId: null, contentHash: 'c'.repeat(64),
});
const zone = zoneSchema.parse({ id: version.zoneId, createdAt: version.recordedAt, currentVersion: version });
const pageTwoVersion = zoneVersionSchema.parse({ ...version, id: '00000000-0000-4000-8000-000000000813', zoneId: '00000000-0000-4000-8000-000000000814', name: 'Sucursal norte' });
const pageTwoZone = zoneSchema.parse({ id: pageTwoVersion.zoneId, createdAt: pageTwoVersion.recordedAt, currentVersion: pageTwoVersion });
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
  vi.mocked(getZonesPage).mockResolvedValue({ items: [zone], page: 1, pageSize: 10, total: 1 });
  vi.mocked(getZone).mockResolvedValue(zone);
  vi.mocked(getZoneVersions).mockResolvedValue({ items: [version] });
  vi.mocked(saveZone).mockResolvedValue(version);
  vi.mocked(deactivateZone).mockResolvedValue({ ...version, enabled: false, version: 2 });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); });

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><ZonesTab /></QueryClientProvider>);
  return client;
}

it('muestra las zonas vigentes con sus coordenadas, radio, estado y versión', async () => {
  mount();
  expect(await screen.findByText('Oficina central')).toBeInTheDocument();
  expect(screen.getByText('19.432608')).toBeInTheDocument();
  expect(screen.getByText('-99.133209')).toBeInTheDocument();
  expect(screen.getByText('75 m')).toBeInTheDocument();
  expect(screen.getByText('Habilitada')).toBeInTheDocument();
  expect(screen.getByText('1ra versión')).toBeInTheDocument();
});

it('muestra el estado vacío sin crear datos ficticios', async () => {
  vi.mocked(getZonesPage).mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
  mount();
  const emptyState = await screen.findByText('No hay zonas registradas en esta página.');
  expect(emptyState).toHaveAttribute('role', 'status');
  expect(screen.queryByText('Cargando zonas…')).not.toBeInTheDocument();
  expect(screen.queryByText('Oficina central')).not.toBeInTheDocument();
});

it('pagina en el servidor y conserva el catálogo paginado', async () => {
  vi.mocked(getZonesPage).mockResolvedValueOnce({ items: [zone], page: 1, pageSize: 10, total: 11 }).mockResolvedValueOnce({ items: [pageTwoZone], page: 2, pageSize: 10, total: 11 });
  mount();
  await screen.findByText('Oficina central');
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  await waitFor(() => expect(getZonesPage).toHaveBeenCalledWith(2));
  expect(await screen.findByText('Sucursal norte')).toBeInTheDocument();
  expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
  expect(screen.queryByText('Oficina central')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Página anterior' })).toBeEnabled();
});

it('crea una zona con el payload correcto y cierra el modal sólo después del éxito', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar nueva zona' }));
  expect(await screen.findByRole('dialog', { name: 'Nueva zona' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Sucursal norte' } });
  fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '19.5' } });
  fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-99.2' } });
  fireEvent.change(screen.getByLabelText('Radio permitido en metros'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar zona' }));
  await waitFor(() => expect(saveZone).toHaveBeenCalledWith(null, { name: 'Sucursal norte', description: null, latitude: '19.5', longitude: '-99.2', radiusMeters: '50', enabled: true }, 'a'.repeat(64)));
  expect(await screen.findByRole('status')).toHaveTextContent(/Zona guardada: versión 1/);
  expect(screen.queryByRole('dialog', { name: 'Nueva zona' })).not.toBeInTheDocument();
});

it('conserva el modal y los datos cuando el backend rechaza la creación', async () => {
  vi.mocked(saveZone).mockRejectedValue(new Error('conflicto'));
  mount();
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar nueva zona' }));
  await screen.findByRole('dialog', { name: 'Nueva zona' });
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Zona en conflicto' } });
  fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '19.5' } });
  fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-99.2' } });
  fireEvent.change(screen.getByLabelText('Radio permitido en metros'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar zona' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible confirmar la operación');
  expect(screen.getByLabelText('Nombre de la zona')).toHaveValue('Zona en conflicto');
  expect(screen.getByRole('dialog', { name: 'Nueva zona' })).toBeInTheDocument();
});

it('rechaza coordenadas fuera de rango sin solicitar una escritura', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar nueva zona' }));
  await screen.findByRole('dialog', { name: 'Nueva zona' });
  fireEvent.change(screen.getByLabelText('Nombre de la zona'), { target: { value: 'Zona inválida' } });
  fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '90.1' } });
  fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-99.2' } });
  fireEvent.change(screen.getByLabelText('Radio permitido en metros'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar zona' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('La latitud debe estar entre -90 y 90');
  expect(saveZone).not.toHaveBeenCalled();
});
