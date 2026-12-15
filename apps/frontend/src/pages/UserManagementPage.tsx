import {
  updateUserRequestSchema,
  type PublicUser,
  type Role,
} from '@checador/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { ApiClientError } from '../api/client';
import { listEmployees } from '../api/employees';
import {
  listUsers,
  resetPassword,
  revokeSessions,
  updateUser,
} from '../api/users';
import { useAuth } from '../auth/AuthContext';
import editIcon from '../assets/icons/Accions/boxicons_edit-alt-filled.svg';
import passwordIcon from '../assets/icons/Accions/mynaui_lock-password-solid.svg';
import accessIcon from '../assets/icons/Accions/fluent_person-delete-20-filled.svg';
import searchIcon from '../assets/icons/search.svg';
import addIcon from '../assets/icons/add-user.svg';
import { CreateUserModal } from '../components/admin/CreateUserModal';
import { EmployeeStatusModal } from '../components/admin/EmployeeStatusModal';
import './UserManagementPage.css';
import '../components/admin/EditUserModal.css';

function errorMessage(error: unknown): string | null {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return null;
}

type UserAction = 'edit' | 'password' | 'access';

const roleLabels: Record<Role, string> = {
  ADMIN: 'Administrador', AUDITOR: 'Auditor', EMPLOYEE: 'Trabajador',
};

function UserEditor({ user, action, onClose }: {
  user: PublicUser;
  action: UserAction;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [enabled, setEnabled] = useState(user.enabled);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['users'] });
  const updateMutation = useMutation({
    mutationFn: () =>
      updateUser(
        user.id,
        { displayName, enabled, roles },
        session!.csrfToken,
      ),
    onSuccess: async () => {
      await refresh();
      if (action === 'edit') onClose();
    },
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

  if (action === 'edit') return (
    <dialog ref={dialog} className="create-user-modal edit-user-modal" aria-labelledby="edit-user-title"
      onCancel={(event) => { event.preventDefault(); if (!updateMutation.isPending) onClose(); }}>
      <h2 id="edit-user-title">Editar usuario</h2>
      <form aria-busy={updateMutation.isPending} onSubmit={(event) => {
        event.preventDefault();
        if (updateMutation.isPending) return;
        setValidationError(null);
        if (!updateUserRequestSchema.safeParse({ displayName, enabled, roles }).success) {
          setValidationError('Revisa el nombre de la persona y selecciona un rol válido.');
          return;
        }
        updateMutation.mutate();
      }}>
        <fieldset className="create-user-fields" disabled={updateMutation.isPending}>
          <legend className="create-user-sr-only">Datos del usuario</legend>
          <div className="create-user-field">
            <label htmlFor="edit-user-username">Nombre de usuario</label>
            <input id="edit-user-username" value={user.username} readOnly aria-describedby="edit-user-username-hint" />
            <p id="edit-user-username-hint" className="create-user-field-hint">No puede modificarse.</p>
          </div>
          <div className="create-user-field">
            <label htmlFor="edit-user-name">Nombre de la persona</label>
            <input id="edit-user-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={120} required />
          </div>
          <label className="create-user-roles edit-user-role">Rol
            <select value={roles.includes('ADMIN') && roles.includes('EMPLOYEE') ? 'ADMIN,EMPLOYEE' : roles.join(',')}
              onChange={(event) => setRoles(event.target.value.split(',') as Role[])} required>
              <option value="ADMIN">Administrador</option>
              <option value="AUDITOR">Auditor</option>
              <option value="EMPLOYEE">Trabajador</option>
              <option value="ADMIN,EMPLOYEE">Administrador y Trabajador</option>
            </select>
          </label>
          <div className="edit-user-access">
            <label className="edit-user-switch">
              <input type="checkbox" role="switch" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} aria-describedby="edit-user-access-hint" />
              <span className="edit-user-switch-track" aria-hidden="true" />
              <span>Cuenta habilitada</span>
            </label>
            <p id="edit-user-access-hint" className="create-user-field-hint">Controla el acceso al sistema, no el estado laboral.</p>
          </div>
        </fieldset>
        <div className="create-user-feedback edit-user-feedback">
          <p>Contraseña {user.mustChangePassword ? 'temporal · cambio pendiente' : 'definitiva'}</p>
          {validationError || currentError ? <p className="create-user-error" role="alert">{validationError ?? currentError}</p> : null}
        </div>
        <div className="create-user-actions edit-user-actions">
          <button type="button" disabled={updateMutation.isPending} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={updateMutation.isPending}>{updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </dialog>
  );

  return (
    <dialog ref={dialog} className="users-editor" aria-labelledby="users-editor-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="users-editor-heading">
        <div>
          <h2 id="users-editor-title">
            {action === 'password' ? 'Restablecer contraseña' : 'Administrar acceso'}
          </h2>
          <p>{user.displayName} · {user.username}</p>
          <p className="users-editor-hint">
            {user.mustChangePassword ? 'Cambio de contraseña pendiente' : 'Contraseña definitiva'}
          </p>
        </div>
        <button type="button" className="users-secondary" onClick={onClose}>Cerrar</button>
      </div>
      {action !== 'password' ? <div className="users-editor-fields">
        <label className="switch-label">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          Habilitada
        </label>
      <button type="button" onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
        {updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
      </button>
      {updateMutation.isSuccess ? <p role="status">Cambios guardados.</p> : null}
      </div> : null}
      {action === 'password' ? <div className="users-editor-fields">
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
        {resetMutation.isSuccess ? <p role="status">Contraseña temporal restablecida.</p> : null}
      </div> : null}
      {action === 'access' ? <>
      <p className="users-editor-hint">Revocar sesiones cerrará las sesiones activas de esta cuenta.</p>
      <button
        type="button"
        className="secondary"
        disabled={revokeMutation.isPending}
        onClick={() => revokeMutation.mutate()}
      >
        Revocar sesiones
      </button>
      </> : null}
      {currentError === null ? null : <p className="error-message" role="alert">{currentError}</p>}
      {revokeMutation.isSuccess ? <p className="success-message">Sesiones revocadas.</p> : null}
    </dialog>
  );
}

export function UserManagementPage() {
  const usersQuery = useQuery({ queryKey: ['users'], queryFn: listUsers });
  const employeesQuery = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees });
  const employeeNumbers = new Map(employeesQuery.data?.filter((employee) => employee.userId !== null)
    .map((employee) => [employee.userId, employee.employeeNumber]));
  const refreshing = usersQuery.isFetching || employeesQuery.isFetching;
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [editor, setEditor] = useState<{ user: PublicUser; action: UserAction } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [creating, setCreating] = useState(false);
  const [employeeAccount, setEmployeeAccount] = useState<PublicUser | undefined>();
  const registration = useRef<HTMLButtonElement>(null);
  const visibleUsers = usersQuery.data?.filter((user) => {
    const query = search.trim().toLocaleLowerCase('es');
    return `${user.displayName} ${user.username}`.toLocaleLowerCase('es').includes(query)
      && (!role || user.roles.some((userRole) => userRole === role))
      && (!status || user.enabled === (status === 'enabled'));
  });
  const closeEditor = () => {
    setEditor(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <div className="users-module">
      <section className="users-admin" aria-labelledby="users-title">
        <h1 id="users-title">Administración de usuarios</h1>
        <div className="users-toolbar">
          <label className="users-search">
            <span className="users-sr-only">Buscar por nombre o usuario</span>
            <img src={searchIcon} alt="" />
            <input type="search" placeholder="Buscar usuario..." value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="users-select">
            <span className="users-sr-only">Filtrar por rol</span>
            <select value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">Todos los roles</option>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="users-select">
            <span className="users-sr-only">Filtrar por estado de cuenta</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Todos los estados</option>
              <option value="enabled">Habilitada</option>
              <option value="disabled">Deshabilitada</option>
            </select>
          </label>
          <button className="users-register" type="button" ref={registration} onClick={() => setCreating(true)}>
            <img src={addIcon} alt="" />Registrar usuario
          </button>
        </div>
        <div className="users-table-panel" aria-busy={refreshing}>
          {usersQuery.isLoading ? <p role="status">Cargando cuentas…</p> : null}
          {usersQuery.isError ? <p className="error-message" role="alert">{errorMessage(usersQuery.error) ?? 'No fue posible cargar las cuentas.'}</p> : null}
          {employeesQuery.isError ? <p className="error-message" role="alert">No fue posible actualizar los números de empleado. Intenta con «Actualizar».</p> : null}
          <table className="users-table" aria-label="Cuentas registradas">
            <thead><tr>
              <th scope="col">Número</th><th scope="col">Nombre visible</th><th scope="col">Usuario</th>
              <th scope="col">Rol</th><th scope="col">Estado de cuenta</th><th scope="col">Acciones</th>
            </tr></thead>
            <tbody>
              {visibleUsers?.map((user) => <tr key={user.id}>
                <td data-label="Número">{employeeNumbers.get(user.id) ?? <span aria-label="Número de empleado no disponible">—</span>}</td>
                <td data-label="Nombre visible">{user.displayName}</td>
                <td data-label="Usuario">{user.username}</td>
                <td data-label="Rol">{user.roles.map((userRole) => roleLabels[userRole]).join(', ')}</td>
                <td data-label="Estado de cuenta"><span className={`users-state users-state--${user.enabled ? 'enabled' : 'disabled'}`}>{user.enabled ? 'Habilitada' : 'Deshabilitada'}</span></td>
                <td data-label="Acciones"><div className="users-actions">
                  {([
                    { action: 'edit', label: 'Editar cuenta', icon: editIcon },
                    { action: 'password', label: 'Restablecer contraseña', icon: passwordIcon },
                    { action: 'access', label: 'Administrar acceso', icon: accessIcon },
                  ] as const).map(({ action, label, icon }) => <button key={action} type="button" title={label}
                    aria-label={`${label}: ${user.username}`} onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setEditor({ user, action });
                    }}><img src={icon} alt="" /></button>)}
                </div></td>
              </tr>)}
            </tbody>
          </table>
          {!usersQuery.isLoading && !usersQuery.isError && visibleUsers?.length === 0 ? <p className="users-empty" role="status">{usersQuery.data?.length === 0 ? 'No hay cuentas registradas.' : 'No hay cuentas que coincidan con los filtros.'}</p> : null}
        </div>
        <div className="users-list-footer">
          <p>El número corresponde al trabajador vinculado. Se muestra el estado de la cuenta, no el de jornada.</p>
          <button className="users-secondary" type="button" onClick={() => void Promise.all([usersQuery.refetch(), employeesQuery.refetch()])} disabled={refreshing}>
            {refreshing ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </section>
      {creating || employeeAccount ? <CreateUserModal existingUser={employeeAccount} onClose={() => {
        setCreating(false);
        setEmployeeAccount(undefined);
        requestAnimationFrame(() => (employeeAccount ? trigger.current : registration.current)?.focus());
      }} /> : null}
      {editor?.action === 'access' ? <EmployeeStatusModal user={editor.user} onClose={closeEditor} onCompleteEmployee={() => {
        setEmployeeAccount(editor.user);
        setEditor(null);
      }} /> : editor ? <UserEditor key={`${editor.user.id}-${editor.action}`} {...editor} onClose={closeEditor} /> : null}
    </div>
  );
}
