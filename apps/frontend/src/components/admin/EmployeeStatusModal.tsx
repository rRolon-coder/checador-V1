import { changeEmployeeStatusRequestSchema, type PublicUser } from '@checador/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { changeEmployeeStatus, findEmployeeForUser } from '../../api/employees';
import { revokeSessions, updateUser } from '../../api/users';
import { useAuth } from '../../auth/AuthContext';
import accessIcon from '../../assets/icons/Accions/fluent_person-delete-20-filled-blue.svg';
import './EmployeeStatusModal.css';

type Action = '' | 'SUSPENDED' | 'INACTIVE' | 'ACTIVE' | 'access' | 'sessions';
const statusLabels = { ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' };

export function EmployeeStatusModal({ user, onClose, onCompleteEmployee }: { user: PublicUser; onClose: () => void; onCompleteEmployee: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const employeeQuery = useQuery({ queryKey: ['employees', 'account', user.id], queryFn: () => findEmployeeForUser(user.id) });
  const employee = employeeQuery.data;
  const [action, setAction] = useState<Action>('');
  const [reason, setReason] = useState('');
  const [endDate, setEndDate] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const laborAction = action === 'SUSPENDED' || action === 'INACTIVE' || action === 'ACTIVE';

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const mutation = useMutation({
    mutationFn: async () => {
      if (action === 'access') await updateUser(user.id, { enabled: !user.enabled }, session!.csrfToken);
      else if (action === 'sessions') await revokeSessions(user.id, session!.csrfToken);
      else if (laborAction && employee) await changeEmployeeStatus(employee.id, {
        status: action, reason: reason.trim() || null,
        ...(action === 'SUSPENDED' ? { suspensionEndDate: endDate || null } : {}),
      }, session!.csrfToken);
      else throw new Error('No action selected');
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users'] }),
        queryClient.invalidateQueries({ queryKey: ['employees'] }),
      ]);
      onClose();
    },
    onSettled: () => { submitting.current = false; },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !action) return;
    setValidationError(null);
    if (laborAction) {
      if (!employee || employeeQuery.isFetching || employeeQuery.isError) return;
      const parsed = changeEmployeeStatusRequestSchema.safeParse({ status: action, reason: reason.trim() || null,
        ...(action === 'SUSPENDED' ? { suspensionEndDate: endDate || null } : {}) });
      if (!parsed.success) { setValidationError(parsed.error.issues[0]?.message ?? 'Revisa los datos ingresados.'); return; }
    }
    submitting.current = true;
    mutation.mutate();
  }
  const error = validationError ?? (mutation.isError ? mutation.error instanceof ApiClientError
    ? mutation.error.message : 'No fue posible completar la operación. Intenta nuevamente.' : null);

  return <dialog ref={dialog} className="employee-status-modal" aria-labelledby="employee-status-title"
    onCancel={(event) => { event.preventDefault(); if (!submitting.current) onClose(); }}>
    <h2 id="employee-status-title"><img src={accessIcon} alt="" />Selecciona una opción del usuario</h2>
    <p className="employee-status-person">{user.displayName} · {user.username}</p>
    {employeeQuery.isPending ? <p role="status">Consultando estado laboral…</p> : null}
    {employeeQuery.isError ? <div role="alert"><p>No fue posible consultar el trabajador vinculado.</p>
      <button type="button" disabled={employeeQuery.isFetching || mutation.isPending} onClick={() => void employeeQuery.refetch()}>Reintentar</button></div> : null}
    {!employeeQuery.isError && employee ? <p>Estado laboral actual: <strong>{statusLabels[employee.status]}</strong></p> : null}
    {employeeQuery.isSuccess && !employee ? <p>Esta cuenta no tiene un trabajador vinculado.</p> : null}
    {employeeQuery.isSuccess && !employee && user.roles.includes('EMPLOYEE') ?
      <button type="button" disabled={mutation.isPending} onClick={onCompleteEmployee}>Completar perfil de trabajador</button> : null}
    <form onSubmit={submit} aria-busy={mutation.isPending}>
      <fieldset disabled={mutation.isPending} className="employee-status-fields">
        <legend className="users-sr-only">Operación sobre el trabajador o la cuenta</legend>
        <label className="employee-status-select">
          <span className="users-sr-only">Selecciona una opción para el usuario</span>
          <select autoFocus required value={action} onChange={(event) => {
            setAction(event.target.value as Action); setReason(''); setEndDate(''); setValidationError(null); mutation.reset();
          }}>
            <option value="" disabled hidden>Selecciona una opción para el usuario</option>
            {employee && !employeeQuery.isError ? <>
              <option value="SUSPENDED">Baja temporal</option>
              <option value="INACTIVE">Baja definitiva</option>
              {employee.status !== 'ACTIVE' ? <option value="ACTIVE">Reactivar trabajador</option> : null}
            </> : null}
            <option value="access">{user.enabled ? 'Deshabilitar cuenta' : 'Habilitar cuenta'}</option>
            <option value="sessions">Revocar sesiones</option>
          </select>
        </label>
        {laborAction ? <>
          <label htmlFor="employee-status-reason">Motivo {action === 'SUSPENDED' ? '(obligatorio)' : '(opcional)'}</label>
          <textarea id="employee-status-reason" rows={3} maxLength={500} required={action === 'SUSPENDED'}
            value={reason} onChange={(event) => setReason(event.target.value)} aria-describedby="employee-status-reason-help" />
          <p id="employee-status-reason-help" className="employee-status-help">Máximo 500 caracteres ({reason.length}/500).</p>
          {action === 'SUSPENDED' ? <>
            <label htmlFor="employee-status-end">Fecha de finalización (opcional)</label>
            <input id="employee-status-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} aria-describedby="employee-status-date-help" />
            <p id="employee-status-date-help" className="employee-status-help">La suspensión es inmediata. {endDate
              ? 'La reactivación automática ocurrirá al día siguiente de la fecha final, según la zona horaria de la instalación.'
              : 'Si no estableces una fecha final, la reactivación deberá realizarse manualmente.'}</p>
          </> : action === 'INACTIVE' ? <p className="employee-status-help">El trabajador podrá reactivarse manualmente.</p> : null}
          <p className="employee-status-help">El estado laboral no cambia el acceso a la cuenta ni cierra sesiones.</p>
        </> : null}
        {action === 'access' ? <p className="employee-status-help">{user.enabled
          ? 'Se impedirá el acceso a la cuenta y se revocarán sus sesiones activas.'
          : 'Se habilitará el acceso a la cuenta.'} El estado laboral no cambiará.</p> : null}
        {action === 'sessions' ? <p className="employee-status-help">Se cerrarán las sesiones activas de esta cuenta. Su habilitación y estado laboral no cambiarán.</p> : null}
      </fieldset>
      <div className="employee-status-feedback" aria-live="polite">{error ? <p role="alert">{error}</p> : null}</div>
      <div className="employee-status-actions">
        <button type="submit" disabled={!action || mutation.isPending || (laborAction && (!employee || employeeQuery.isFetching || employeeQuery.isError))}>{mutation.isPending ? 'Procesando…' : 'Confirmar'}</button>
        <button type="button" disabled={mutation.isPending} onClick={onClose}>Cancelar</button>
      </div>
    </form>
  </dialog>;
}
