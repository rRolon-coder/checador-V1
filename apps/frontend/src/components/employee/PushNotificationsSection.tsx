import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '../../api/client';
import { base64UrlToBytes, deletePushDevice, getPushConfig, getPushDevices, registerPushSubscription, removeLocalPushSubscription, sendPushTest } from '../../api/push';
import { useAuth } from '../../auth/AuthContext';
import './PushNotificationsSection.css';

const deviceIdKey = 'on-time:push-device-id';
function messageFor(error: unknown) { return error instanceof ApiClientError || error instanceof Error ? error.message : 'No fue posible actualizar las notificaciones. Intenta nuevamente.'; }
function isInstalled() { return (window.matchMedia?.('(display-mode: standalone)').matches ?? false) || Boolean((navigator as Navigator & { standalone?: boolean }).standalone); }
function browserSupportsPush() { return window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator && (!/iphone|ipad|ipod/i.test(navigator.userAgent) || isInstalled()); }

export function PushNotificationsSection() {
  const { session } = useAuth();
  const client = useQueryClient();
  const [feedback, setFeedback] = useState('');
  const config = useQuery({ queryKey: ['employee-push', 'config'], queryFn: getPushConfig, enabled: Boolean(session), retry: false, staleTime: 60_000 });
  const devices = useQuery({ queryKey: ['employee-push', 'devices'], queryFn: getPushDevices, enabled: Boolean(session && config.data?.enabled), retry: false });
  const supported = useMemo(browserSupportsPush, []);
  const permission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  const activate = useMutation({
    mutationFn: async () => {
      if (!supported) throw new Error('Este navegador necesita HTTPS, una PWA instalada y soporte de Web Push.');
      if (!config.data?.enabled || !config.data.publicKey) throw new Error('Las notificaciones están desactivadas en el servidor.');
      if (Notification.permission === 'denied') throw new Error('El permiso de notificaciones está denegado. Actívalo desde la configuración del navegador.');
      const permissionResult = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permissionResult !== 'granted') throw new Error('No se concedió el permiso para mostrar notificaciones.');
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error('La aplicación necesita HTTPS y un service worker activo para suscribirse.');
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(config.data.publicKey) });
      const payload = subscription.toJSON();
      const device = await registerPushSubscription({ ...payload, deviceLabel: navigator.platform || 'Dispositivo móvil' }, session!.csrfToken);
      window.localStorage.setItem(deviceIdKey, device.id);
      return device;
    },
    onSuccess: async () => { setFeedback('Notificaciones activadas en este dispositivo.'); await client.invalidateQueries({ queryKey: ['employee-push', 'devices'] }); },
    onError: error => setFeedback(messageFor(error)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      await deletePushDevice(id, session!.csrfToken);
      if (window.localStorage.getItem(deviceIdKey) === id) {
        await removeLocalPushSubscription();
        window.localStorage.removeItem(deviceIdKey);
      }
    },
    onSuccess: async () => { setFeedback('Dispositivo eliminado.'); await client.invalidateQueries({ queryKey: ['employee-push', 'devices'] }); },
    onError: error => setFeedback(messageFor(error)),
  });
  const test = useMutation({ mutationFn: (id: string) => sendPushTest(id, session!.csrfToken), onSuccess: () => setFeedback('Notificación de prueba encolada. Puede tardar unos segundos.'), onError: error => setFeedback(messageFor(error)) });

  if (config.isPending) return <section className="employee-push panel" aria-label="Notificaciones"><h2>Notificaciones</h2><p>Consultando disponibilidad…</p></section>;
  if (config.isError) return <section className="employee-push panel" aria-label="Notificaciones"><h2>Notificaciones</h2><p role="alert">{messageFor(config.error)}</p></section>;
  if (!config.data?.enabled || !config.data.publicKey) return <section className="employee-push panel" aria-label="Notificaciones"><h2>Notificaciones</h2><p>Las notificaciones no están disponibles actualmente.</p></section>;
  if (!supported) return <section className="employee-push panel" aria-label="Notificaciones"><h2>Notificaciones</h2><p>{/iphone|ipad|ipod/i.test(navigator.userAgent) && !isInstalled() ? 'Instala ON TIME en la pantalla de inicio para activar Web Push en iOS.' : 'Este navegador requiere HTTPS, una PWA instalada y soporte de Web Push para activar notificaciones.'}</p></section>;
  return <section className="employee-push panel" aria-labelledby="employee-push-title">
    <h2 id="employee-push-title">Notificaciones</h2>
    <p className="employee-push-hint">Actívalas sólo si deseas recibir recordatorios de comida y salida. El registro de asistencia funciona independientemente.</p>
    <p>Permiso: {permission === 'granted' ? 'concedido' : permission === 'denied' ? 'denegado' : 'pendiente'}</p>
    {permission === 'denied' ? <p role="alert">El permiso fue denegado. Actívalo desde la configuración del navegador.</p> : null}
    {feedback ? <p role="status">{feedback}</p> : null}
    <div className="employee-push-actions"><button type="button" disabled={activate.isPending || permission === 'denied'} onClick={() => activate.mutate()}>{activate.isPending ? 'Activando…' : 'Activar en este dispositivo'}</button>{devices.data?.length ? <span>{devices.data.length} dispositivo{devices.data.length === 1 ? '' : 's'} registrado{devices.data.length === 1 ? '' : 's'}</span> : null}</div>
    {devices.isError ? <p role="alert">{messageFor(devices.error)}</p> : null}
    {devices.data?.length ? <ul className="employee-push-devices">{devices.data.map(device => <li key={device.id}><span>{device.deviceLabel ?? 'Dispositivo sin nombre'}<small>{device.lastSuccessAt ? `Último envío aceptado: ${new Date(device.lastSuccessAt).toLocaleString('es-MX')}` : 'Sin envíos aceptados'}</small></span><span><button type="button" disabled={remove.isPending || test.isPending} onClick={() => test.mutate(device.id)}>Probar</button><button type="button" disabled={remove.isPending || test.isPending} onClick={() => remove.mutate(device.id)}>Eliminar</button></span></li>)}</ul> : <p>No hay dispositivos registrados.</p>}
  </section>;
}
