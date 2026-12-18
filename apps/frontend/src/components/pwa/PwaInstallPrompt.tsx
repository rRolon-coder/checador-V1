import { useEffect, useState } from 'react';
import './PwaInstallPrompt.css';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isStandalone() {
  return (window.matchMedia?.('(display-mode: standalone)').matches ?? false) || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
}

export function PwaInstallPrompt({ updateAvailable = false, onUpdate }: { updateAvailable?: boolean; onUpdate?: () => void }) {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [visible, setVisible] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const dismissedUntil = Number(window.localStorage.getItem('on-time:pwa-install-dismissed-until') ?? 0);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !('beforeinstallprompt' in window));
    const onBeforeInstallPrompt = (event: Event) => {
      if (isStandalone()) return;
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
      if (dismissedUntil <= Date.now()) setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  useEffect(() => {
    if (updateAvailable) setVisible(true);
  }, [updateAvailable]);

  if (!online) return <aside className="pwa-install-prompt" role="alert"><p>Sin conexión. Necesitas internet para registrar asistencia; no se guardó ningún registro local.</p><button type="button" onClick={() => window.location.reload()}>Reintentar</button></aside>;
  if (!visible || isStandalone()) return null;
  if (updateAvailable) return <aside className="pwa-install-prompt" role="status"><p>Hay una actualización disponible.</p><button type="button" onClick={onUpdate}>Actualizar</button><button type="button" className="pwa-install-dismiss" onClick={() => setVisible(false)}>Más tarde</button></aside>;
  if (ios) return <aside className="pwa-install-prompt" role="status"><p>Instala ON TIME desde Safari: toca Compartir y después “Agregar a inicio”.</p><button type="button" className="pwa-install-dismiss" onClick={() => setVisible(false)}>Entendido</button></aside>;
  if (!installEvent) return null;
  return <aside className="pwa-install-prompt" role="status"><p>Instala ON TIME en tu dispositivo para abrirlo como aplicación.</p><button type="button" onClick={() => { void installEvent.prompt(); void installEvent.userChoice.finally(() => { setInstallEvent(null); setVisible(false); }); }}>Instalar</button><button type="button" className="pwa-install-dismiss" onClick={() => { window.localStorage.setItem('on-time:pwa-install-dismissed-until', String(Date.now() + 7 * 24 * 60 * 60 * 1000)); setVisible(false); }}>Más tarde</button></aside>;
}
