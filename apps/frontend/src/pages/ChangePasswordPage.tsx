import { changePasswordRequestSchema } from '@checador/contracts';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

import { changePassword } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import logo from '../assets/LogoPrincipal.svg';
import './LoginPage.css';
import './ChangePasswordPage.css';
import './UserManagementPage.css';
import { PasswordField } from '../components/forms/PasswordField';

export function ChangePasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const employeeView = location.pathname === '/account/password' && auth.hasRole('EMPLOYEE') && !auth.hasRole('ADMIN') && !auth.session?.user.mustChangePassword;
  const from: unknown = (location.state as { from?: unknown } | null)?.from;
  const cancelDestination = from === '/employee/history' ? from : '/employee';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      changePassword(input, auth.session!.csrfToken),
    onSuccess: (session) => {
      auth.setSession(session);
    },
  });

  useEffect(() => {
    if (!mutation.data || auth.session?.user.mustChangePassword !== false) return;
    void navigate('/', { replace: true });
  }, [auth.session?.user.mustChangePassword, mutation.data, navigate]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);
    if (newPassword !== confirmation) {
      setLocalError('La confirmación no coincide.');
      return;
    }
    const parsed = changePasswordRequestSchema.safeParse({
      currentPassword,
      newPassword,
    });
    if (!parsed.success) {
      setLocalError('La nueva contraseña debe tener entre 12 y 128 caracteres y ser diferente.');
      return;
    }
    mutation.mutate(parsed.data);
  };

  const serverError =
    mutation.error instanceof ApiClientError ? mutation.error.message : null;

  return (
    <section className={employeeView ? 'employee-password-page' : 'login-page change-password-page'} aria-labelledby="change-password-title">
      <form className={employeeView ? 'users-editor employee-password-form' : 'change-password-form'} onSubmit={submit}>
        {!employeeView ? <>
        <img className="login-logo" src={logo} alt="ON TIME" width={227} height={69} />
        <p className="change-password-eyebrow">
          {auth.session?.user.mustChangePassword ? 'Cambio obligatorio' : 'Seguridad'}
        </p>
        </> : null}
        <h1 id="change-password-title">Cambiar contraseña</h1>
        <p className="change-password-help">La contraseña debe contener entre 12 y 128 caracteres.</p>
        <PasswordField id="change-current-password" label="Contraseña actual" className={employeeView ? 'employee-password-field' : 'login-field'} value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" maxLength={128} required />
        <PasswordField id="change-new-password" label="Nueva contraseña" className={employeeView ? 'employee-password-field' : 'login-field'} value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={12} maxLength={128} required />
        <PasswordField id="change-password-confirmation" label="Confirmar nueva contraseña" className={employeeView ? 'employee-password-field' : 'login-field'} value={confirmation} onChange={setConfirmation} autoComplete="new-password" minLength={12} maxLength={128} required />
        {localError === null && serverError === null ? null : (
          <p className="login-error" role="alert">{localError ?? serverError}</p>
        )}
        <div className={employeeView ? 'employee-password-actions' : undefined}>
        {employeeView ? <button type="button" className="users-secondary" disabled={mutation.isPending} onClick={() => { void navigate(cancelDestination); }}>Cancelar</button> : null}
        <button className={employeeView ? undefined : 'login-submit'} type="submit" disabled={mutation.isPending}>
          Guardar contraseña
        </button>
        </div>
      </form>
    </section>
  );
}
