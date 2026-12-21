import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { getRoleHomePath } from '../auth/roleHome';
import logo from '../assets/LogoPrincipal.svg';
import './StatusPages.css';

export function AccessDeniedPage() {
  const auth = useAuth();
  return (
    <main className="on-time-status-page">
      <section className="on-time-status-card" aria-labelledby="access-denied-title">
        <img src={logo} alt="ON TIME" width="227" height="69" />
        <p className="on-time-status-code">403</p>
        <h1 id="access-denied-title">Acceso denegado</h1>
        <p>No tienes permisos para consultar esta sección.</p>
        <Link className="on-time-status-primary" to={auth.session === null ? '/login' : getRoleHomePath(auth.session.user.roles)}>Volver al inicio</Link>
      </section>
    </main>
  );
}

export function SessionExpiredPage() {
  const auth = useAuth();
  return (
    <main className="on-time-status-page">
      <section className="on-time-status-card" aria-labelledby="session-expired-title">
        <img src={logo} alt="ON TIME" width="227" height="69" />
        <p className="on-time-status-code">Sesión cerrada</p>
        <h1 id="session-expired-title">Tu sesión ha expirado</h1>
        <p>Tu sesión ha expirado. Inicia sesión nuevamente para continuar</p>
        <Link className="on-time-status-primary" to="/login" onClick={auth.clearExpired}>
          Iniciar sesión
        </Link>
      </section>
    </main>
  );
}
