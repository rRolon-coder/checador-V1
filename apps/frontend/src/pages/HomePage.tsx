import { useAuth } from '../auth/AuthContext';
import { AdminDashboardPage } from './AdminDashboardPage';

export function HomePage() {
  const { session } = useAuth();
  if (session?.user.roles.includes('ADMIN')) return <AdminDashboardPage />;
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
