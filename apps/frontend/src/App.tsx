import { useEffect, useState } from 'react';

import { getReadiness } from './api/health';

type ConnectionState = 'checking' | 'connected' | 'error';

export function App() {
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('checking');

  useEffect(() => {
    const controller = new AbortController();

    void getReadiness(controller.signal)
      .then(() => setConnectionState('connected'))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setConnectionState('error');
        }
      });

    return () => controller.abort();
  }, []);

  const messages: Record<ConnectionState, string> = {
    checking: 'Comprobando conexión…',
    connected: 'Frontend, backend y PostgreSQL están conectados.',
    error: 'No fue posible conectar con el backend y PostgreSQL.',
  };

  return (
    <main className="page">
      <section className="card" aria-labelledby="page-title">
        <p className="eyebrow">Fase 0</p>
        <h1 id="page-title">Checador</h1>
        <p>Entorno inicial del sistema de control de asistencia.</p>
        <p className={`status status--${connectionState}`} role="status">
          <span aria-hidden="true" className="status__indicator" />
          {messages[connectionState]}
        </p>
      </section>
    </main>
  );
}
