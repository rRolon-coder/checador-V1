import { useAuth } from '../auth/AuthContext';

export function HomePage() {
  const { session } = useAuth();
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
