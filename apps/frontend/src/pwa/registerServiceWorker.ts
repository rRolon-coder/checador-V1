export function registerServiceWorker(onUpdate?: () => void) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
    const notifyUpdate = () => onUpdate?.();
    if (registration.waiting) notifyUpdate();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate();
      });
    });
  }).catch(() => {
    // La aplicación continúa funcionando como web si el registro no está disponible.
  });
}
