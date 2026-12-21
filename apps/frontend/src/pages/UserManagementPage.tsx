import { operationalStatePresentation } from '../presentation/attendance';
import {
  updateUserRequestSchema,
  type PublicUser,
  type Role,
} from '@checador/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { ApiClientError } from '../api/client';
import { listEmployees } from '../api/employees';
import { getEmployee, listScheduleAssignedEmployeeIds, listSchedules } from '../api/employeeManagement';
import { getUserAttendance, userAttendanceQueryKey } from '../api/userAttendance';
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
import { EmployeeInformation } from '../components/admin/EmployeeInformation';
import { EmployeeStatusModal } from '../components/admin/EmployeeStatusModal';
import './UserManagementPage.css';
import '../components/admin/EditUserModal.css';
import { PasswordField } from '../components/forms/PasswordField';
import { SEARCH_CAPTURE_MAX_LENGTH } from '../components/forms/inputRestrictions';
import { CustomSelect } from '../components/forms/CustomSelect';

function errorMessage(error: unknown): string | null {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return null;
}

type UserAction = 'edit' | 'password' | 'access';

const ALL_SCHEDULES = '__all__';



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
  const [displayNameEditing, setDisplayNameEditing] = useState(false);
  const [enabled, setEnabled] = useState(user.enabled);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [tab, setTab] = useState<'account' | 'labor'>('account');
  const [laborOpened, setLaborOpened] = useState(false);
  const [laborBusy, setLaborBusy] = useState(false);
  const [laborDirty, setLaborDirty] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const employeeQuery = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees, enabled: action === 'edit' && user.roles.includes('EMPLOYEE') });
  const employee = employeeQuery.data?.find((item) => item.userId === user.id);
  const employeeDetailQuery = useQuery({
    queryKey: ['employees', 'detail', employee?.id],
    queryFn: () => getEmployee(employee!.id),
    enabled: Boolean(employee) && action === 'edit',
  });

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

  const accountDirty = displayName !== user.displayName
    || enabled !== user.enabled
    || roles.join(',') !== user.roles.join(',');
  const requestClose = () => {
    if (updateMutation.isPending || laborBusy) return;
    if ((action === 'edit' && (accountDirty || laborDirty))
      && !window.confirm('Hay cambios sin guardar. ¿Quieres cerrar el modal?')) return;
    onClose();
  };
  const saveAccountChanges = () => {
    if (updateMutation.isPending) return;
    setValidationError(null);
    if (!updateUserRequestSchema.safeParse({ displayName, enabled, roles }).success) {
      setValidationError('Revisa el nombre de la persona y selecciona un rol válido.');
      return;
    }
    updateMutation.mutate();
  };

  if (action === 'edit') return (
    <dialog ref={dialog} className="create-user-modal edit-user-modal user-editor-dialog" aria-labelledby="edit-user-title"
      onCancel={(event) => { event.preventDefault(); requestClose(); }}>
      <div className="edit-user-header">
        <div className="edit-user-title-row">
          {displayNameEditing ? <input id="edit-user-name" className="edit-user-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={120} required aria-label="Nombre visible de la cuenta" /> : <h2 id="edit-user-title" className="edit-user-name">{displayName}</h2>}
          <button type="button" className="edit-user-title-edit" title={displayNameEditing ? 'Dejar de editar nombre' : 'Editar nombre visible'} aria-label={displayNameEditing ? 'Dejar de editar nombre' : 'Editar nombre visible'} onClick={() => setDisplayNameEditing(current => !current)} disabled={updateMutation.isPending || laborBusy}>
            <img src={editIcon} alt="" aria-hidden="true" />
          </button>
        </div>
        {user.roles.includes('EMPLOYEE') ? <div className="edit-user-tabs" role="tablist" aria-label="Información del usuario">
          <button type="button" role="tab" id="account-tab" aria-controls="account-panel" aria-selected={tab === 'account'} disabled={laborBusy || updateMutation.isPending} onClick={() => setTab('account')}>Estado del personal</button>
          <button type="button" role="tab" id="labor-tab" aria-controls="labor-panel" aria-selected={tab === 'labor'} disabled={laborBusy || updateMutation.isPending} onClick={() => { setLaborOpened(true); setTab('labor'); }}>Información laboral</button>
        </div> : null}
      </div>
      <div id="account-panel" role={user.roles.includes('EMPLOYEE') ? 'tabpanel' : undefined} aria-labelledby={user.roles.includes('EMPLOYEE') ? 'account-tab' : undefined} hidden={tab !== 'account'}>
      <form className="edit-user-account-form" aria-busy={updateMutation.isPending} onSubmit={(event) => { event.preventDefault(); saveAccountChanges(); }}>
        <fieldset className="create-user-fields edit-user-account-fields" disabled={updateMutation.isPending}>
          <legend className="create-user-sr-only">Datos del usuario</legend>
          <div className="create-user-field account-field account-field-status">
            <label>Estado de la cuenta/habilitación</label>
            <label className="edit-user-switch">
              <input type="checkbox" role="switch" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} aria-describedby="edit-user-access-hint" />
              <span className="edit-user-switch-track" aria-hidden="true" />
              <span>{enabled ? 'Activo' : 'Deshabilitado'}</span>
            </label>
            <span id="edit-user-access-hint" className="create-user-field-hint">Controla el acceso al sistema, no el estado laboral.</span>
          </div>
          <div className="create-user-field account-field">
            <label htmlFor="edit-user-username">Nombre de usuario</label>
            <output id="edit-user-username" aria-describedby="edit-user-username-hint">{user.username}</output>
            <p id="edit-user-username-hint" className="create-user-field-hint">No puede modificarse.</p>
          </div>
          <label className="create-user-roles edit-user-role account-field">Rol
            <CustomSelect value={roles.includes('ADMIN') && roles.includes('EMPLOYEE') ? 'ADMIN,EMPLOYEE' : roles.join(',')}
              onChange={(value) => setRoles(value.split(',') as Role[])} required options={[{ value: 'ADMIN', label: 'Administrador' }, { value: 'AUDITOR', label: 'Auditor' }, { value: 'EMPLOYEE', label: 'Trabajador' }, { value: 'ADMIN,EMPLOYEE', label: 'Administrador y Trabajador' }]} />
          </label>
          <div className="create-user-field account-field account-field-readonly">
            <label>Número telefónico con código de país</label>
            <output>{employeeDetailQuery.data?.phoneE164 ?? employee?.phoneE164 ?? 'Sin teléfono vinculado'}</output>
          </div>
          <div className="create-user-field account-field account-field-readonly">
            <label>Número de trabajador</label>
            <output>{employee?.employeeNumber ?? 'No disponible'}</output>
          </div>
          <div className="create-user-field account-field account-field-readonly">
            <label>Número de seguro social</label>
            <output>{employeeDetailQuery.data?.socialSecurityNumber ? '•••••••••••' : 'No capturado'}</output>
          </div>
        </fieldset>
        <div className="create-user-feedback edit-user-feedback">
          <p>Contraseña {user.mustChangePassword ? 'temporal · cambio pendiente' : 'definitiva'}</p>
          {validationError || currentError ? <p className="create-user-error" role="alert">{validationError ?? currentError}</p> : null}
        </div>
        <div className="create-user-actions edit-user-actions">
          <button type="button" disabled={updateMutation.isPending} onClick={requestClose}>Cancelar</button>
          <button type="submit" disabled={updateMutation.isPending}>{updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
      </div>
      {laborOpened ? <div hidden={tab !== 'labor'} id="labor-panel" role="tabpanel" aria-labelledby="labor-tab">
        <EmployeeInformation user={user} onBusy={setLaborBusy} onDirtyChange={setLaborDirty} />
        <div className="create-user-actions edit-user-actions">
          <button type="button" disabled={updateMutation.isPending || laborBusy} onClick={requestClose}>Cancelar</button>
          <button type="button" disabled={updateMutation.isPending || laborBusy} onClick={saveAccountChanges}>{updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </div> : null}
    </dialog>
  );

  return (
    <dialog ref={dialog} className="users-editor user-action-dialog" aria-labelledby="users-editor-title"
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
        {action !== 'password' ? <button type="button" className="users-secondary" onClick={onClose}>Cerrar</button> : null}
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
        <PasswordField id="reset-user-temporary-password" label="Nueva contraseña temporal" className="create-user-field" autoComplete="new-password"
          value={temporaryPassword} onChange={setTemporaryPassword} minLength={12} maxLength={128} />
        <div className="users-editor-password-actions">
          <button type="button" className="users-editor-password-close" onClick={onClose}>Cerrar</button>
          <button type="button" className="users-editor-password-submit" disabled={temporaryPassword.length < 12 || resetMutation.isPending} onClick={() => resetMutation.mutate()}>
            {resetMutation.isPending ? 'Restableciendo…' : 'Restablecer'}
          </button>
        </div>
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
  const schedulesQuery = useQuery({ queryKey: ['employee-management', 'schedules'], queryFn: listSchedules, staleTime: 60_000 });
  const employeesByUser = new Map(employeesQuery.isError ? [] : employeesQuery.data?.filter((employee) => employee.userId !== null)
    .map((employee) => [employee.userId, employee]));
  const hasLinkedEmployees = employeesByUser.size > 0;
  const attendanceQuery = useQuery({
    queryKey: userAttendanceQueryKey, queryFn: getUserAttendance,
    enabled: employeesQuery.isSuccess && hasLinkedEmployees,
    staleTime: 30_000, refetchInterval: 60_000, retry: false,
  });
  const attendanceByEmployee = new Map(attendanceQuery.isError ? [] : attendanceQuery.data?.items.map((day) => [day.employeeId, day]));
  const employeeDataReady = employeesQuery.isSuccess;
  const attendanceReady = employeeDataReady && (!hasLinkedEmployees || attendanceQuery.isSuccess);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [scheduleId, setScheduleId] = useState('');
  const [status, setStatus] = useState('');
  const scheduleEmployeesQuery = useQuery({
    queryKey: ['employee-management', 'schedules', 'assigned', scheduleId],
    queryFn: () => listScheduleAssignedEmployeeIds(scheduleId),
    enabled: Boolean(scheduleId),
    staleTime: 60_000,
  });
  const refreshing = usersQuery.isFetching || employeesQuery.isFetching || attendanceQuery.isFetching || schedulesQuery.isFetching || scheduleEmployeesQuery.isFetching;
  const [editor, setEditor] = useState<{ user: PublicUser; action: UserAction } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [creating, setCreating] = useState(false);
  const [employeeAccount, setEmployeeAccount] = useState<PublicUser | undefined>();
  const registration = useRef<HTMLButtonElement>(null);
  const scheduleEmployees = scheduleId && scheduleEmployeesQuery.isSuccess ? new Set(scheduleEmployeesQuery.data) : null;
  const visibleUsers = usersQuery.data?.filter((user) => {
    const query = search.trim().toLocaleLowerCase('es');
    const employee = employeesByUser.get(user.id);
    const state = employee ? attendanceByEmployee.get(employee.id)?.operationalState : undefined;
    if ((query && !employeeDataReady) || (status && !attendanceReady) || (scheduleId && !scheduleEmployeesQuery.isSuccess)) return false;
    return `${user.displayName} ${employee?.fullName ?? ''} ${employee?.employeeNumber ?? ''} ${user.username}`.toLocaleLowerCase('es').includes(query)
      && (!role || user.roles.some((userRole) => userRole === role))
      && (!scheduleEmployees || (employee ? scheduleEmployees.has(employee.id) : false))
      && (!status || state === status);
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
            <span className="users-sr-only">Buscar por nombre, usuario o número</span>
            <img src={searchIcon} alt="" />
            <input type="search" placeholder="Buscar empleado..." disabled={!employeeDataReady} value={search} maxLength={SEARCH_CAPTURE_MAX_LENGTH} autoComplete="off" spellCheck={false} aria-label="Buscar por nombre, usuario o número" onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="users-select">
            <span className="users-sr-only">Filtrar por rol</span>
            <CustomSelect value={role} onChange={setRole} options={[{ value: '', label: 'Todos los roles' }, ...Object.entries(roleLabels).map(([value, label]) => ({ value, label }))]} />
          </label>
          <label className="users-select">
            <span className="users-sr-only">Filtrar por turno</span>
            <CustomSelect value={scheduleId || ''} onChange={(value) => setScheduleId(value === ALL_SCHEDULES ? '' : value)} placeholder="Turno" disabled={schedulesQuery.isPending || schedulesQuery.isError}
              options={[{ value: ALL_SCHEDULES, label: 'Todos los turnos' }, ...(schedulesQuery.data?.filter((schedule) => schedule.currentVersion).map((schedule) => ({ value: schedule.id, label: schedule.currentVersion?.name ?? 'Turno' })) ?? [])]} />
          </label>
          <label className="users-select">
            <span className="users-sr-only">Filtrar por estado operativo</span>
            <CustomSelect disabled={!attendanceReady} value={status} onChange={setStatus} options={[{ value: '', label: 'Todos los estados' }, ...Object.entries(operationalStatePresentation).map(([value, { label }]) => ({ value, label }))]} />
          </label>
          <button className="users-register" type="button" ref={registration} onClick={() => setCreating(true)}>
            <img src={addIcon} alt="" />Registrar usuario
          </button>
        </div>
        <div className="users-table-panel" aria-busy={refreshing}>
          {usersQuery.isLoading ? <p role="status">Cargando cuentas…</p> : null}
          {usersQuery.isError ? <p className="error-message" role="alert">{errorMessage(usersQuery.error) ?? 'No fue posible cargar las cuentas.'} <button className="users-secondary" type="button" disabled={usersQuery.isFetching} onClick={() => void usersQuery.refetch()} aria-label="Reintentar consulta de cuentas">Reintentar</button></p> : null}
          {employeesQuery.isError ? <p className="error-message" role="alert">No fue posible actualizar los perfiles vinculados ni completar los filtros. <button className="users-secondary" type="button" disabled={employeesQuery.isFetching} onClick={() => void employeesQuery.refetch()} aria-label="Reintentar consulta de perfiles">Reintentar</button></p> : null}
          {employeesQuery.isLoading ? <p role="status">Consultando perfiles vinculados…</p> : null}
          {schedulesQuery.isError ? <p className="error-message" role="alert">No fue posible consultar los turnos para filtrar usuarios. El filtro de turno no está disponible. <button className="users-secondary" type="button" disabled={schedulesQuery.isFetching} onClick={() => void schedulesQuery.refetch()} aria-label="Reintentar consulta de turnos">Reintentar</button></p> : null}
          {scheduleId && scheduleEmployeesQuery.isPending ? <p role="status">Consultando trabajadores del turno…</p> : null}
          {scheduleId && scheduleEmployeesQuery.isError ? <p className="error-message" role="alert">No fue posible consultar los trabajadores del turno seleccionado. <button className="users-secondary" type="button" disabled={scheduleEmployeesQuery.isFetching} onClick={() => void scheduleEmployeesQuery.refetch()} aria-label="Reintentar consulta del turno">Reintentar</button></p> : null}
          {hasLinkedEmployees && attendanceQuery.isPending ? <p role="status">Consultando estados de asistencia…</p> : null}
          {hasLinkedEmployees && attendanceQuery.isError ? <p className="error-message" role="alert">No fue posible consultar todos los estados de asistencia. El filtro de estados no está disponible. <button className="users-secondary" type="button" disabled={attendanceQuery.isFetching} onClick={() => void attendanceQuery.refetch()} aria-label="Reintentar consulta de asistencia">Reintentar</button></p> : null}
          <table className="users-table" aria-label="Cuentas registradas">
            <thead><tr>
              <th scope="col">Número</th><th scope="col">Nombre completo</th><th scope="col">Usuario</th>
              <th scope="col">Rol</th><th scope="col">Estado</th><th scope="col">Acciones</th>
            </tr></thead>
            <tbody>
              {visibleUsers?.map((user) => {
                const employee = employeesByUser.get(user.id);
                const day = employee ? attendanceByEmployee.get(employee.id) : undefined;
                const detail = day?.originalStatus === 'COMPLETED' ? 'Jornada finalizada' : day?.originalStatus === 'INCOMPLETE'
                  ? 'Jornada cerrada incompleta; no implica una salida registrada' : day && !day.originalDayId ? 'Sin jornada registrada para esta fecha' : undefined;
                return <tr key={user.id}>
                <td data-label="Número">{employee?.employeeNumber ?? <span aria-label="Número de empleado no disponible">—</span>}</td>
                <td data-label="Nombre completo" title={employee && employee.fullName !== user.displayName ? `Nombre de la cuenta: ${user.displayName}. El nombre laboral se administra por separado.` : undefined}>{employee?.fullName ?? user.displayName}</td>
                <td data-label="Usuario">{user.username}</td>
                <td data-label="Rol">{user.roles.map((userRole) => roleLabels[userRole]).join(', ')}</td>
                <td data-label="Estado">{day ? <span title={detail} className="users-state" style={{ color: operationalStatePresentation[day.operationalState].color }}><img src={operationalStatePresentation[day.operationalState].icon} alt="" />{operationalStatePresentation[day.operationalState].label}{detail ? <span className="users-sr-only"> · {detail}</span> : null}</span>
                  : <span aria-label={employee ? 'Estado de asistencia no disponible' : employeeDataReady ? 'Sin trabajador vinculado' : 'Vinculación no disponible'}>—</span>}</td>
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
              </tr>; })}
            </tbody>
          </table>
          {!usersQuery.isLoading && !usersQuery.isError && employeeDataReady && (!status || attendanceReady) && (!scheduleId || scheduleEmployeesQuery.isSuccess) && visibleUsers?.length === 0 ? <p className="users-empty" role="status">{usersQuery.data?.length === 0 ? 'No hay cuentas registradas.' : 'No hay cuentas que coincidan con los filtros.'}</p> : null}
        </div>
      </section>
      {creating || employeeAccount ? <CreateUserModal existingUser={employeeAccount} onClose={() => {
        setCreating(false);
        setEmployeeAccount(undefined);
        requestAnimationFrame(() => (employeeAccount ? trigger.current : registration.current)?.focus());
      }} /> : null}
      {editor?.action === 'access' ? <EmployeeStatusModal user={editor.user} onClose={closeEditor}
        onEditAccount={() => setEditor({ user: editor.user, action: 'edit' })}
        onResetPassword={() => setEditor({ user: editor.user, action: 'password' })}
        onCompleteEmployee={() => {
          setEmployeeAccount(editor.user);
          setEditor(null);
        }} /> : editor ? <UserEditor key={`${editor.user.id}-${editor.action}`} {...editor} onClose={closeEditor} /> : null}
    </div>
  );
}
