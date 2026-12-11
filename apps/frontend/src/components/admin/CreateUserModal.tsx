import { createUserRequestSchema, type Role } from '@checador/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { createUser } from '../../api/users';
import { useAuth } from '../../auth/AuthContext';
import './CreateUserModal.css';

export function CreateUserModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof createUser>[0]) => createUser(input, session!.csrfToken),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onSettled: () => { submitting.current = false; },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setValidationError(null);
    mutation.reset();
    const parsed = createUserRequestSchema.safeParse({ username, displayName, temporaryPassword, roles });
    if (!parsed.success) {
      setValidationError('Revisa usuario, nombre, contraseña temporal y selecciona una combinación válida de roles.');
      return;
    }
    submitting.current = true;
    mutation.mutate(parsed.data);
  };
  const error = validationError ?? (mutation.isError
    ? mutation.error instanceof ApiClientError ? mutation.error.message : 'No fue posible crear la cuenta. Intenta nuevamente.'
    : null);

  return (
    <dialog ref={dialog} className="create-user-modal" aria-labelledby="create-user-title"
      onCancel={(event) => { event.preventDefault(); if (!submitting.current) onClose(); }}>
      <h2 id="create-user-title">Crear nuevo usuario</h2>
      <form onSubmit={submit} aria-busy={mutation.isPending}>
        <fieldset className="create-user-fields" disabled={mutation.isPending}>
          <legend className="create-user-sr-only">Datos de la nueva cuenta</legend>
          <div className="create-user-field">
            <label htmlFor="create-user-username">Nombre de usuario</label>
            <input id="create-user-username" autoFocus autoComplete="off" placeholder="Ej. worker01" value={username}
              onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={64}
              aria-describedby="create-user-username-hint" required />
            <p id="create-user-username-hint" className="create-user-field-hint">
              Identificador único para iniciar sesión. No podrá modificarse posteriormente.
            </p>
          </div>
          <div className="create-user-field">
            <label htmlFor="create-user-display-name">Nombre de la persona</label>
            <input id="create-user-display-name" autoComplete="off" placeholder="Ej. Ana López" value={displayName}
              onChange={(event) => setDisplayName(event.target.value)} maxLength={120}
              aria-describedby="create-user-display-name-hint" required />
            <p id="create-user-display-name-hint" className="create-user-field-hint">
              Nombre que se mostrará dentro del sistema.
            </p>
          </div>
          <label>
            <span className="create-user-sr-only">Contraseña temporal</span>
            <input type="password" autoComplete="new-password" placeholder="Ingresa contraseña de usuario"
              value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)}
              minLength={12} maxLength={128} aria-describedby="create-user-password-hint" required />
          </label>
          <label className="create-user-roles">
            <span className="create-user-sr-only">Selecciona un rol</span>
            <select value={roles.join(',')} onChange={(event) => setRoles(event.target.value ? event.target.value.split(',') as Role[] : [])} required>
              <option value="" disabled>Selecciona un rol</option>
              <option value="ADMIN">Administrador</option>
              <option value="AUDITOR">Auditor</option>
              <option value="EMPLOYEE">Trabajador</option>
              <option value="ADMIN,EMPLOYEE">Administrador y Trabajador</option>
            </select>
          </label>
        </fieldset>
        <div className="create-user-feedback">
          <p id="create-user-password-hint">Contraseña temporal: mínimo 12 caracteres.</p>
          <p>Rol seleccionado: {roles.map((role) => ({ ADMIN: 'Administrador', AUDITOR: 'Auditor', EMPLOYEE: 'Trabajador' })[role]).join(', ') || 'Ninguno'}</p>
          {error ? <p className="create-user-error" role="alert">{error}</p> : null}
        </div>
        <div className="create-user-actions">
          <button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Creando…' : 'Crear usuario'}</button>
          <button type="button" disabled={mutation.isPending} onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}
