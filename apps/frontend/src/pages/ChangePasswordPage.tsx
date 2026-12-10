import { changePasswordRequestSchema } from '@checador/contracts';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import { changePassword } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function ChangePasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      changePassword(input, auth.session!.csrfToken),
    onSuccess: (session) => {
      auth.setSession(session);
      void navigate('/', { replace: true });
    },
  });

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
    <main className="centered-page">
      <form className="panel auth-panel" onSubmit={submit}>
        <p className="eyebrow">
          {auth.session?.user.mustChangePassword ? 'Cambio obligatorio' : 'Seguridad'}
        </p>
        <h1>Cambiar contraseña</h1>
        <p>La contraseña debe contener entre 12 y 128 caracteres.</p>
        <label>
          Contraseña actual
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </label>
        <label>
          Nueva contraseña
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
        </label>
        <label>
          Confirmar nueva contraseña
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
          />
        </label>
        {localError === null && serverError === null ? null : (
          <p className="error-message">{localError ?? serverError}</p>
        )}
        <button type="submit" disabled={mutation.isPending}>
          Guardar contraseña
        </button>
      </form>
    </main>
  );
}
