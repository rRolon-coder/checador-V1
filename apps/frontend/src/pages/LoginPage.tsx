import { loginRequestSchema } from '@checador/contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';

import { login } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getRoleHomePath } from '../auth/roleHome';
import logo from '../assets/LogoPrincipal.svg';
import passwordEye from '../assets/icons/password-eye.svg';
import passwordEyeOff from '../assets/icons/password-eye-off.svg';
import { sanitizeUsernameCapture } from '../components/forms/inputRestrictions';
import './LoginPage.css';

export function LoginPage() {
  const auth = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const submitting = useRef(false);
  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (session) => auth.setSession(session),
    onSettled: () => { submitting.current = false; },
  });

  if (auth.session !== null) {
    return <Navigate to={auth.session.user.mustChangePassword ? '/change-password' : getRoleHomePath(auth.session.user.roles)} replace />;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    const parsed = loginRequestSchema.safeParse({ username, password });
    if (!parsed.success) return;
    submitting.current = true;
    mutation.mutate(parsed.data);
  };

  const message =
    mutation.error instanceof ApiClientError
      ? mutation.error.message
      : mutation.isError
        ? 'No fue posible iniciar sesión.'
        : null;

  return (
    <main className="login-page">
      <div className="login-content">
        <img className="login-logo" src={logo} alt="ON TIME" width={227} height={69} />
        <form className="login-form" onSubmit={submit} aria-labelledby="login-title">
          <h1 id="login-title">Inicia sesión</h1>
          <label className="login-field">
            <span className="login-sr-only">Usuario</span>
            <input
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Ingresa usuario..."
              value={username}
              onChange={(event) => setUsername(sanitizeUsernameCapture(event.target.value))}
              minLength={3}
              maxLength={64}
              required
            />
          </label>
          <div className="login-password-field">
            <label className="login-field">
              <span className="login-sr-only">Contraseña</span>
              <input
                id="login-password"
                type={passwordVisible ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Ingresa contraseña..."
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                maxLength={128}
                required
              />
            </label>
            <button
              className="login-password-toggle"
              type="button"
              aria-label={passwordVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-controls="login-password"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setPasswordVisible((visible) => !visible)}
            >
              <img src={passwordVisible ? passwordEye : passwordEyeOff} alt="" aria-hidden="true" />
            </button>
          </div>
          <div className="login-feedback" aria-live="polite">
            {message === null ? null : <p className="login-error">{message}</p>}
          </div>
          <button className="login-submit" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Ingresando…' : 'Comenzar'}
          </button>
        </form>
      </div>
    </main>
  );
}
