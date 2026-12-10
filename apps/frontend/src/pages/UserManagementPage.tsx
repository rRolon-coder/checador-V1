import {
  createUserRequestSchema,
  type PublicUser,
  type Role,
} from '@checador/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { ApiClientError } from '../api/client';
import {
  createUser,
  listUsers,
  resetPassword,
  revokeSessions,
  updateUser,
} from '../api/users';
import { useAuth } from '../auth/AuthContext';
import { RolePicker } from '../components/RolePicker';

function errorMessage(error: unknown): string | null {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return null;
}

function CreateUserForm() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [roles, setRoles] = useState<Role[]>(['EMPLOYEE']);
  const [validationError, setValidationError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof createUser>[0]) =>
      createUser(input, session!.csrfToken),
    onSuccess: async () => {
      setUsername('');
      setDisplayName('');
      setTemporaryPassword('');
      setRoles(['EMPLOYEE']);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setValidationError(null);
    const parsed = createUserRequestSchema.safeParse({
      username,
      displayName,
      temporaryPassword,
      roles,
    });
    if (!parsed.success) {
      setValidationError(
        'Revisa usuario, nombre, contraseña temporal y selecciona una combinación válida de roles.',
      );
      return;
    }
    mutation.mutate(parsed.data);
  };

  return (
    <form className="panel form-grid" onSubmit={submit}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">Administración</p>
          <h2>Nueva cuenta</h2>
        </div>
      </div>
      <label>
        Usuario
        <input value={username} onChange={(event) => setUsername(event.target.value)} required />
      </label>
      <label>
        Nombre visible
        <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
      </label>
      <label>
        Contraseña temporal
        <input
          type="password"
          minLength={12}
          autoComplete="new-password"
          value={temporaryPassword}
          onChange={(event) => setTemporaryPassword(event.target.value)}
          required
        />
      </label>
      <RolePicker roles={roles} onChange={setRoles} />
      {validationError === null && !mutation.isError ? null : (
        <p className="error-message">{validationError ?? errorMessage(mutation.error)}</p>
      )}
      <button type="submit" disabled={mutation.isPending}>Crear cuenta</button>
    </form>
  );
}

function UserEditor({ user }: { user: PublicUser }) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [enabled, setEnabled] = useState(user.enabled);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [temporaryPassword, setTemporaryPassword] = useState('');

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['users'] });
  const updateMutation = useMutation({
    mutationFn: () =>
      updateUser(
        user.id,
        { displayName, enabled, roles },
        session!.csrfToken,
      ),
    onSuccess: refresh,
  });
  const resetMutation = useMutation({
    mutationFn: () =>
      resetPassword(user.id, { temporaryPassword }, session!.csrfToken),
    onSuccess: async () => {
      setTemporaryPassword('');
      await refresh();
    },
  });
  const revokeMutation = useMutation({
    mutationFn: () => revokeSessions(user.id, session!.csrfToken),
  });

  const currentError =
    errorMessage(updateMutation.error) ??
    errorMessage(resetMutation.error) ??
    errorMessage(revokeMutation.error);

  return (
    <article className="user-card">
      <div className="section-heading">
        <div>
          <h3>{user.username}</h3>
          <p className="muted">
            {user.mustChangePassword ? 'Cambio de contraseña pendiente' : 'Contraseña definitiva'}
          </p>
        </div>
        <label className="switch-label">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          Habilitada
        </label>
      </div>
      <label>
        Nombre visible
        <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
      </label>
      <RolePicker roles={roles} onChange={setRoles} />
      <button type="button" onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
        Guardar cambios
      </button>
      <div className="inline-form">
        <label>
          Nueva contraseña temporal
          <input
            type="password"
            minLength={12}
            autoComplete="new-password"
            value={temporaryPassword}
            onChange={(event) => setTemporaryPassword(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="secondary"
          disabled={temporaryPassword.length < 12 || resetMutation.isPending}
          onClick={() => resetMutation.mutate()}
        >
          Restablecer
        </button>
      </div>
      <button
        type="button"
        className="secondary"
        disabled={revokeMutation.isPending}
        onClick={() => revokeMutation.mutate()}
      >
        Revocar sesiones
      </button>
      {currentError === null ? null : <p className="error-message">{currentError}</p>}
      {revokeMutation.isSuccess ? <p className="success-message">Sesiones revocadas.</p> : null}
    </article>
  );
}

export function UserManagementPage() {
  const usersQuery = useQuery({ queryKey: ['users'], queryFn: listUsers });

  return (
    <div className="content-stack">
      <CreateUserForm />
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Cuentas</p>
            <h2>Usuarios registrados</h2>
          </div>
          <button className="secondary" type="button" onClick={() => void usersQuery.refetch()}>
            Actualizar
          </button>
        </div>
        {usersQuery.isLoading ? <p>Cargando cuentas…</p> : null}
        {usersQuery.isError ? (
          <p className="error-message">{errorMessage(usersQuery.error) ?? 'No fue posible cargar las cuentas.'}</p>
        ) : null}
        <div className="user-grid">
          {usersQuery.data?.map((user) => <UserEditor key={user.id} user={user} />)}
        </div>
      </section>
    </div>
  );
}
