import { useAuth } from '../auth/AuthContext';
import { getRoleHomePath } from '../auth/roleHome';
import { Navigate } from 'react-router-dom';
import { AdminDashboardPage } from './AdminDashboardPage';

export function HomePage() {
  const { session } = useAuth();
  if (session?.user.roles.includes('ADMIN')) return <AdminDashboardPage />;
  if (session !== null && (session.user.roles.includes('AUDITOR') || session.user.roles.includes('EMPLOYEE'))) {
    return <Navigate to={getRoleHomePath(session.user.roles)} replace />;
  }
  return (
    <section className="panel">
      <p className="eyebrow">Sesión activa</p>
      <h1>Hola, {session?.user.displayName}</h1>
      <p>
        Tu perfil está preparado. Los módulos de asistencia, reportes y gestión laboral se
        implementarán en sus fases correspondientes.
      </p>
      <p className="muted">Roles: {session?.user.roles.join(', ')}</p>
    </section>
  );
}
