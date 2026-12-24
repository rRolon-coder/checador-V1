import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '../../api/client';
import { base64UrlToBytes, deletePushDevice, getPushConfig, getPushDevices, registerPushSubscription, removeLocalPushSubscription } from '../../api/push';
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
      let applicationServerKey: Uint8Array<ArrayBuffer>;
      try {
        applicationServerKey = base64UrlToBytes(config.data.publicKey);
      } catch {
        throw new Error('No fue posible activar las notificaciones. Intenta nuevamente más tarde.');
      }
      const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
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
  const localDeviceId = window.localStorage.getItem(deviceIdKey);
  const localDevice = devices.data?.find(device => device.id === localDeviceId);

  if (config.isPending) return <section className="employee-push employee-push-menu" aria-label="Notificaciones"><h2>Notificaciones</h2><p>Consultando disponibilidad…</p></section>;
  if (config.isError) return <section className="employee-push employee-push-menu" aria-label="Notificaciones"><h2>Notificaciones</h2><p role="alert">{messageFor(config.error)}</p></section>;
  if (!config.data?.enabled || !config.data.publicKey) return <section className="employee-push employee-push-menu" aria-label="Notificaciones"><h2>Notificaciones</h2><p>Las notificaciones no están disponibles actualmente.</p></section>;
  if (!supported) return <section className="employee-push employee-push-menu" aria-label="Notificaciones"><h2>Notificaciones</h2><p>{/iphone|ipad|ipod/i.test(navigator.userAgent) && !isInstalled() ? 'Instala ON TIME en la pantalla de inicio para activar Web Push.' : 'Este navegador no permite activar notificaciones.'}</p></section>;
  return <section className="employee-push employee-push-menu" aria-labelledby="employee-push-title">
    <h2 id="employee-push-title">Notificaciones</h2>
    <p className="employee-push-hint">Recordatorios de comida, salida y horas extra.</p>
    {permission === 'denied' ? <p role="alert">Activa el permiso desde la configuración del navegador.</p> : null}
    {feedback ? <p role="status">{feedback}</p> : null}
    <div className="employee-push-actions"><button type="button" disabled={activate.isPending || remove.isPending || permission === 'denied'} onClick={() => localDevice ? remove.mutate(localDevice.id) : activate.mutate()}>{activate.isPending ? 'Activando…' : remove.isPending ? 'Desactivando…' : localDevice ? 'Desactivar notificaciones' : 'Activar notificaciones'}</button></div>
    {devices.isError ? <p role="alert">{messageFor(devices.error)}</p> : null}
  </section>;
}
