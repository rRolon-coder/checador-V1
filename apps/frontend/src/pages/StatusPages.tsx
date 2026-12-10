import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';

export function AccessDeniedPage() {
  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">403</p>
        <h1>Acceso denegado</h1>
        <p>No tienes permisos para consultar esta sección.</p>
        <Link className="button-link" to="/">Volver al inicio</Link>
      </section>
    </main>
  );
}

export function SessionExpiredPage() {
  const auth = useAuth();
  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">Sesión cerrada</p>
        <h1>Tu sesión expiró</h1>
        <p>Inicia sesión nuevamente para continuar.</p>
        <Link className="button-link" to="/login" onClick={auth.clearExpired}>
          Ir al inicio de sesión
        </Link>
      </section>
    </main>
  );
}
