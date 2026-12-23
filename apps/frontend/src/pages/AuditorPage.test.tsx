import { authenticatedSessionSchema, extractionPageSchema, type Role } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as EvidenceModule from '../api/evidence';
import { extractEvidence, getEvidenceExports } from '../api/evidence';
vi.mock('../api/evidence', async (importOriginal) => ({ ...await importOriginal<typeof EvidenceModule>(), extractEvidence: vi.fn(), getEvidenceExports: vi.fn() }));
import { App } from '../App';
import { getCurrentSession, login, logout, changePassword } from '../api/auth';

vi.mock('../api/auth', () => ({ getCurrentSession: vi.fn(), login: vi.fn(), logout: vi.fn(), changePassword: vi.fn() }));
const session = authenticatedSessionSchema.parse({ user: {
  id: '00000000-0000-4000-8000-000000000001', username: 'auditor.test', displayName: 'Auditor de prueba',
  enabled: true, mustChangePassword: false, roles: ['AUDITOR'],
  createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
}, csrfToken: 'a'.repeat(64) });
function renderApp(path = '/') {
  window.history.replaceState({}, '', path);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
}
beforeEach(() => {
  vi.mocked(getCurrentSession).mockResolvedValue(session);
  vi.mocked(logout).mockResolvedValue(undefined);
  vi.mocked(getEvidenceExports).mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); window.history.replaceState({}, '', '/'); });

it('dirige al auditor a su panel y no simula extracción ni agrega navegación administrativa', async () => {
  renderApp();
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/auditor');
  expect(screen.getByRole('button', { name: 'Extraer datos' })).toBeEnabled();
  expect(screen.getByText(/Las fechas limitan únicamente/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Cuentas' })).not.toBeInTheDocument();
  const start = screen.getByLabelText('Fecha inicial');
  const end = screen.getByLabelText('Fecha final');
  fireEvent.change(start, { target: { value: '2030-01-01' } });
  fireEvent.change(end, { target: { value: '2030-02-01' } });
  expect(end).toHaveAttribute('min', '2030-01-01');
  expect(start).toHaveAttribute('max', '2030-02-01');
  expect(login).not.toHaveBeenCalled();
});

it.each<Role>(['ADMIN', 'EMPLOYEE'])('deniega el acceso directo a %s', async (role) => {
  vi.mocked(getCurrentSession).mockResolvedValue({ ...session, user: { ...session.user, roles: [role] } });
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
});

it('mantiene el cambio obligatorio antes de abrir el panel y vuelve a él después', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue({ ...session, user: { ...session.user, mustChangePassword: true } });
  vi.mocked(changePassword).mockResolvedValue(session);
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Extraer datos' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'temporal-prueba-123' } });
  fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'definitiva-prueba-456' } });
  fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), { target: { value: 'definitiva-prueba-456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/auditor');
});

it('abre el panel después de iniciar sesión como auditor', async () => {
  vi.mocked(getCurrentSession).mockResolvedValue(null);
  vi.mocked(login).mockResolvedValue(session);
  renderApp('/login');
  fireEvent.change(await screen.findByLabelText('Usuario'), { target: { value: 'auditor.test' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'password-prueba-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/auditor');
});

it('revalida la sesión al restaurar una página desde BFCache', async () => {
  vi.mocked(getCurrentSession).mockReset();
  vi.mocked(getCurrentSession).mockResolvedValueOnce(session).mockResolvedValueOnce(null);
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();

  const pageShow = new Event('pageshow');
  Object.defineProperty(pageShow, 'persisted', { value: true });
  window.dispatchEvent(pageShow);

  expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

it('permite reintentar logout y conserva el CSRF de la sesión', async () => {
  vi.mocked(logout).mockRejectedValueOnce(new Error('private error'));
  renderApp('/auditor');
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cerrar sesión');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
  expect(logout).toHaveBeenLastCalledWith(session.csrfToken);
});


it('extrae sin fechas, bloquea solicitudes duplicadas y confirma sólo al recibir el archivo', async () => {
  let finish!: () => void;
  vi.mocked(extractEvidence).mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
  renderApp('/auditor');
  const button = await screen.findByRole('button', { name: 'Extraer datos' });
  fireEvent.click(button); fireEvent.click(button);
  await waitFor(() => expect(extractEvidence).toHaveBeenCalledTimes(1));
  expect(extractEvidence).toHaveBeenCalledWith({}, session.csrfToken, expect.any(Function));
  expect(button).toBeDisabled();
  expect(screen.queryByText(/Archivo recibido/)).not.toBeInTheDocument();
  finish();
  expect(await screen.findByText(/Archivo recibido/)).toBeInTheDocument();
});

it.each(['Fecha inicial', 'Fecha final'])('no envía una extracción con sólo %s', async (label) => {
  renderApp('/auditor');
  await screen.findByRole('button', { name: 'Extraer datos' });
  fireEvent.change(screen.getByLabelText(label), { target: { value: '2026-12-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Extraer datos' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Selecciona ambas fechas');
  expect(extractEvidence).not.toHaveBeenCalled();
});

it('muestra el historial de extracciones vacío sin inventar registros', async () => {
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Historial de extracciones'));
  expect(await screen.findByText('No hay extracciones registradas.')).toBeInTheDocument();
  expect(getEvidenceExports).toHaveBeenCalledWith(1);
  expect(screen.queryByText('Generada')).not.toBeInTheDocument();
});

it('permite reintentar el historial de extracciones después de un error', async () => {
  vi.mocked(getEvidenceExports).mockRejectedValueOnce(new Error('Servicio no disponible'));
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Historial de extracciones'));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible consultar el historial de extracciones.');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay extracciones registradas.')).toBeInTheDocument();
  expect(getEvidenceExports).toHaveBeenCalledTimes(2);
});

it('presenta responsable, periodo, estado y hash de una extracción real', async () => {
  const auditorId = session.user.id;
  const extraction = extractionPageSchema.parse({
    page: 1, pageSize: 20, total: 1,
    items: [{
      id: '00000000-0000-4000-8000-000000000801', auditorId, createdAt: '2030-01-15T18:00:00.000Z',
      filters: { report: { from: '2030-01-01', to: '2030-01-15', view: 'EFFECTIVE' } },
      packageHash: 'a'.repeat(64), status: 'GENERATED', scope: {},
    }],
  });
  vi.mocked(getEvidenceExports).mockResolvedValueOnce(extraction);
  renderApp('/auditor');
  expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Historial de extracciones'));
  expect(await screen.findByText('2030-01-01 a 2030-01-15')).toBeInTheDocument();
  const extractionRecord = screen.getByText('2030-01-01 a 2030-01-15').closest('details');
  if (!extractionRecord) throw new Error('No se encontró el registro de extracción.');
  const record = within(extractionRecord);
  const valueFor = (label: string): HTMLElement => {
    const term = record.getByText(label, { selector: 'dt', exact: true });
    if (!(term.nextElementSibling instanceof HTMLElement)) throw new Error(`No se encontró el valor de ${label}.`);
    return term.nextElementSibling;
  };
  expect(valueFor('Identificador')).toHaveTextContent('00000000-0000-4000-8000-000000000801');
  expect(valueFor('Periodo solicitado')).toHaveTextContent('2030-01-01 a 2030-01-15');
  expect(valueFor('Responsable')).toHaveTextContent(auditorId);
  expect(valueFor('Estado')).toHaveTextContent('Generada');
  expect(valueFor('Hash del paquete')).toHaveTextContent('a'.repeat(64));
});
