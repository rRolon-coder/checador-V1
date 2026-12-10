import { loginRequestSchema } from '@checador/contracts';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';

import { login } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function LoginPage() {
  const auth = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (session) => auth.setSession(session),
  });

  if (auth.session !== null) {
    return <Navigate to={auth.session.user.mustChangePassword ? '/change-password' : '/'} replace />;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = loginRequestSchema.safeParse({ username, password });
    if (parsed.success) mutation.mutate(parsed.data);
  };

  const message =
    mutation.error instanceof ApiClientError
      ? mutation.error.message
      : mutation.isError
        ? 'No fue posible iniciar sesión.'
        : null;

  return (
    <main className="centered-page">
      <form className="panel auth-panel" onSubmit={submit}>
        <p className="eyebrow">Acceso seguro</p>
        <h1>Checador</h1>
        <label>
          Usuario
          <input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {message === null ? null : <p className="error-message">{message}</p>}
        <button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Ingresando…' : 'Iniciar sesión'}
        </button>
      </form>
    </main>
  );
}
