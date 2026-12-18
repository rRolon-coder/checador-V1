import { createEmployeeRequestSchema, createUserRequestSchema, employeePhoneVersionSchema, type EmployeeSummary, type PublicUser, type Role } from '@checador/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { createUser } from '../../api/users';
import { createEmployee, findEmployeeForUser } from '../../api/employees';
import { getEmployee, setEmployeePhone } from '../../api/employeeManagement';
import { useAuth } from '../../auth/AuthContext';
import { SensitiveNssField } from './SensitiveNssField';
import './CreateUserModal.css';
import { PasswordField } from '../forms/PasswordField';
import { sanitizePhoneCapture, sanitizeUsernameCapture } from '../forms/inputRestrictions';
import { CustomSelect } from '../forms/CustomSelect';
import { setEmployeeOvertimeAuthorization } from '../../api/overtime';

function employeeWriteError(error: unknown) {
  return error instanceof ApiClientError && error.response.code === 'EMPLOYEE_NSS_CONFLICT'
    ? 'El NSS ya está registrado para otro trabajador. Ingresa un NSS distinto.'
    : error instanceof ApiClientError ? error.message : 'Revisa la conexión y reintenta.';
}

export function CreateUserModal({ onClose, existingUser }: { onClose: () => void; existingUser?: PublicUser | undefined }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [createdUser, setCreatedUser] = useState<PublicUser | undefined>(existingUser);
  const [username, setUsername] = useState(existingUser?.username ?? '');
  const [displayName, setDisplayName] = useState(existingUser?.displayName ?? '');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [roles, setRoles] = useState<Role[]>(existingUser?.roles ?? []);
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [hireDate, setHireDate] = useState('');
  const [socialSecurityNumber, setSocialSecurityNumber] = useState('');
  const [phone, setPhone] = useState('+52');
  const [createdEmployee, setCreatedEmployee] = useState<EmployeeSummary | null>(null);
  const [overtimeEnabled, setOvertimeEnabled] = useState(false);
  const [overtimeAuthorizationPending, setOvertimeAuthorizationPending] = useState(false);
  const [step, setStep] = useState<'account' | 'employee' | 'phone'>('account');
  const normalizedPhone = phone.trim().replace(/[\s()-]/g, '');
  const optionalPhone = normalizedPhone === '+52' ? '' : normalizedPhone;
  const needsEmployee = roles.includes('EMPLOYEE');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!needsEmployee) {
      setOvertimeEnabled(false);
      setOvertimeAuthorizationPending(false);
    }
  }, [needsEmployee]);

  const invalidateCreatedRecords = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['users'] }),
      queryClient.invalidateQueries({ queryKey: ['employees'] }),
    ]);
  };

  const retryOvertimeAuthorization = useMutation({
    mutationFn: async () => {
      if (!createdEmployee) throw new Error('No existe un trabajador vinculado para autorizar horas extra.');
      return setEmployeeOvertimeAuthorization(createdEmployee.id, true, session!.csrfToken);
    },
    retry: false,
    onSuccess: async () => {
      setOvertimeAuthorizationPending(false);
      await invalidateCreatedRecords();
      onClose();
    },
  });

  const mutation = useMutation({
    retry: false,
    mutationFn: async () => {
      let account = createdUser;
      if (!account) {
        setStep('account');
        account = await createUser(createUserRequestSchema.parse({ username, displayName, temporaryPassword, roles }), session!.csrfToken);
        setCreatedUser(account);
        setTemporaryPassword('');
      }
      if (needsEmployee) {
        setStep(createdEmployee ? 'phone' : 'employee');
        // Recover confirmed writes after a lost response before attempting another write.
        let employee: EmployeeSummary | null = createdEmployee;
        if (!employee) {
          employee = await findEmployeeForUser(account.id)
            ?? await createEmployee({
              employeeNumber: employeeNumber.trim(), fullName: account.displayName, userId: account.id,
              ...(hireDate ? { hireDate } : {}),
              ...(socialSecurityNumber ? { socialSecurityNumber } : {}),
            }, session!.csrfToken);
          setCreatedEmployee(employee);
          setEmployeeNumber(employee.employeeNumber);
        }
        if (optionalPhone) {
          setStep('phone');
          const current = createdEmployee ? await getEmployee(employee.id) : employee;
          if (current.phoneE164 !== optionalPhone) await setEmployeePhone(employee.id, optionalPhone, session!.csrfToken);
        }
        if (overtimeEnabled) {
          try {
            await setEmployeeOvertimeAuthorization(employee.id, true, session!.csrfToken);
            setOvertimeAuthorizationPending(false);
          } catch (error) {
            setOvertimeAuthorizationPending(true);
            throw error;
          }
        }
      }
    },
    onSuccess: async () => {
      await invalidateCreatedRecords();
      onClose();
    },
    onError: async () => {
      await invalidateCreatedRecords();
    },
    onSettled: () => { submitting.current = false; },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setValidationError(null);
    mutation.reset();
    const parsed = createUserRequestSchema.safeParse({ username, displayName, temporaryPassword, roles });
    if (!createdUser && !parsed.success) {
      setValidationError('Revisa usuario, nombre, contraseña temporal y selecciona una combinación válida de roles.');
      return;
    }
    if (needsEmployee && !createdEmployee && !createEmployeeRequestSchema.safeParse({ employeeNumber, fullName: displayName }).success) {
      setValidationError('Revisa el nombre y el número de empleado (entre 1 y 40 caracteres, sin contar espacios al inicio o al final).');
      return;
    }
    if (needsEmployee && !createdEmployee && !createEmployeeRequestSchema.safeParse({
      employeeNumber, fullName: displayName,
      ...(hireDate ? { hireDate } : {}),
      ...(socialSecurityNumber ? { socialSecurityNumber } : {}),
    }).success) {
      setValidationError('Revisa la fecha de contratación y el NSS: la fecha debe ser válida y el NSS debe tener exactamente 11 dígitos.');
      return;
    }
    if (needsEmployee && optionalPhone && !employeePhoneVersionSchema.shape.phoneE164.safeParse(optionalPhone).success) {
      setValidationError('Ingresa un teléfono internacional válido: +, código de país y número (entre 8 y 15 dígitos), o déjalo vacío para completarlo después.');
      return;
    }
    if (!needsEmployee) setOvertimeEnabled(false);
    submitting.current = true;
    mutation.mutate();
  };
  const busy = mutation.isPending || retryOvertimeAuthorization.isPending;
  const error = validationError ?? (mutation.isError
    ? overtimeAuthorizationPending
      ? `La cuenta y el trabajador se crearon correctamente, pero no se pudo guardar la autorización de horas extra. ${employeeWriteError(mutation.error)} Puedes reintentar sólo esa autorización.`
      : step === 'phone'
        ? `La cuenta y el perfil laboral ya están creados. No se pudo confirmar el teléfono. ${employeeWriteError(mutation.error)} Puedes corregirlo y reintentar sólo este paso o completarlo después desde Editar usuario → Información laboral.`
        : mutation.error instanceof ApiClientError
          ? employeeWriteError(mutation.error)
          : createdUser
            ? 'No fue posible completar el perfil laboral. Reintenta para comprobar la vinculación y completar el registro.'
            : 'No fue posible crear la cuenta. Intenta nuevamente.'
    : retryOvertimeAuthorization.isError
      ? `No se pudo guardar la autorización de horas extra. ${employeeWriteError(retryOvertimeAuthorization.error)} Puedes reintentar.`
      : null);

  return (
    <dialog ref={dialog} className="create-user-modal" aria-labelledby="create-user-title"
      onCancel={(event) => { event.preventDefault(); if (!submitting.current && !busy) onClose(); }}>
      <h2 id="create-user-title">{existingUser ? 'Completar perfil de trabajador' : 'Crear nuevo usuario'}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset className="create-user-fields" disabled={busy}>
          <legend className="create-user-sr-only">Datos de la nueva cuenta</legend>
          <div className="create-user-field">
            <label htmlFor="create-user-username">Nombre de usuario</label>
            <input id="create-user-username" disabled={!!createdUser} autoFocus={!existingUser} autoComplete="off" placeholder="Ej. worker01" value={username}
              onChange={(event) => setUsername(sanitizeUsernameCapture(event.target.value))} minLength={3} maxLength={64}
              aria-describedby="create-user-username-hint" required />
            <p id="create-user-username-hint" className="create-user-field-hint">
              Identificador único para iniciar sesión. No podrá modificarse posteriormente.
            </p>
          </div>
          <div className="create-user-field">
            <label htmlFor="create-user-display-name">Nombre de la persona</label>
            <input id="create-user-display-name" disabled={!!createdUser} autoComplete="off" placeholder="Ej. Ana López" value={displayName}
              onChange={(event) => setDisplayName(event.target.value)} maxLength={120}
              aria-describedby="create-user-display-name-hint" required />
            <p id="create-user-display-name-hint" className="create-user-field-hint">
              Nombre que se mostrará dentro del sistema.
            </p>
          </div>
          {!createdUser ? <label>
            <span className="create-user-sr-only">Contraseña temporal</span>
            <PasswordField id="create-user-temporary-password" label="Contraseña temporal" className="create-user-field" autoComplete="new-password"
              value={temporaryPassword} onChange={setTemporaryPassword} minLength={12} maxLength={128}
              describedBy="create-user-password-hint" required />
          </label> : null}
          <label className="create-user-roles">
            <span className="create-user-sr-only">Selecciona un rol</span>
            <CustomSelect disabled={!!createdUser} value={roles.join(',')} onChange={(value) => { const nextRoles = value ? value.split(',') as Role[] : []; setRoles(nextRoles); if (!nextRoles.includes('EMPLOYEE')) setOvertimeEnabled(false); }} required options={[{ value: '', label: 'Selecciona un rol', disabled: true }, { value: 'ADMIN', label: 'Administrador' }, { value: 'AUDITOR', label: 'Auditor' }, { value: 'EMPLOYEE', label: 'Trabajador' }, { value: 'ADMIN,EMPLOYEE', label: 'Administrador y Trabajador' }]} />
          </label>
          {needsEmployee ? <><div className="create-user-field">
            <label htmlFor="create-user-employee-number">Número de empleado</label>
            <input id="create-user-employee-number" disabled={!!createdEmployee} autoFocus={!!existingUser} autoComplete="off" placeholder="Ej. EMP001"
              value={employeeNumber} onChange={(event) => setEmployeeNumber(event.target.value)} minLength={1} maxLength={40}
              aria-describedby="create-user-employee-number-hint" required />
            <p id="create-user-employee-number-hint" className="create-user-field-hint">Identificador laboral único, de 1 a 40 caracteres.</p>
          </div>
          <div className="create-user-field">
            <label htmlFor="create-user-hire-date">Fecha de contratación (opcional)</label>
            <input id="create-user-hire-date" type="date" value={hireDate} onChange={event => setHireDate(event.target.value)} />
            <p className="create-user-field-hint">Fecha local en formato YYYY-MM-DD.</p>
          </div>
          <SensitiveNssField id="create-user-social-security-number" label="Número de seguridad social (NSS, opcional)" value={socialSecurityNumber}
            onChange={setSocialSecurityNumber} hint="Exactamente 11 dígitos. Conserva los ceros iniciales." resetKey={existingUser?.id ?? 'new-employee'} />
          <div className="create-user-field">
            <label htmlFor="create-user-phone">Teléfono de contacto (opcional)</label>
            <input id="create-user-phone" name="employeePhone" type="tel" autoComplete="tel" value={phone}
              onChange={event => setPhone(sanitizePhoneCapture(event.target.value))} maxLength={32} inputMode="tel" pattern="[+0-9()\s-]*" placeholder="+52" aria-describedby="create-user-phone-hint create-user-phone-optional" />
            <p id="create-user-phone-hint" className="create-user-field-hint">Dato de contacto opcional del trabajador.</p>
            <p id="create-user-phone-optional" className="create-user-field-hint">Puedes cambiar el código de país. Si lo dejas vacío o sólo con +52, podrás vincularlo después en Editar usuario → Información laboral.</p>
          </div></> : null}
          {needsEmployee ? <label className="create-user-overtime-toggle"><input type="checkbox" checked={overtimeEnabled} onChange={event => setOvertimeEnabled(event.target.checked)} />Permitir realizar horas extra</label> : null}
        </fieldset>
        <div className="create-user-feedback">
          {!createdUser ? <p id="create-user-password-hint">Contraseña temporal: mínimo 12 caracteres.</p> : null}
          {createdUser && needsEmployee && !createdEmployee ? <p role="status">La cuenta ya existe. Falta completar o verificar el perfil laboral. No se creará otra cuenta.
            Si cierras, puedes retomar desde «Administrar acceso» de esta cuenta y «Completar perfil de trabajador».</p> : null}
          <p>Rol seleccionado: {roles.map((role) => ({ ADMIN: 'Administrador', AUDITOR: 'Auditor', EMPLOYEE: 'Trabajador' })[role]).join(', ') || 'Ninguno'}</p>
          {error ? <p className="create-user-error" role="alert">{error}</p> : null}
          {overtimeAuthorizationPending ? <button type="button" className="create-user-inline-retry" disabled={retryOvertimeAuthorization.isPending} onClick={() => retryOvertimeAuthorization.mutate()}>{retryOvertimeAuthorization.isPending ? 'Guardando autorización…' : 'Reintentar autorización de horas extra'}</button> : null}
        </div>
        <div className="create-user-actions">
          <button type="submit" disabled={busy || overtimeAuthorizationPending}>{mutation.isPending ? 'Creando…' : createdEmployee ? optionalPhone ? 'Guardar teléfono' : 'Finalizar sin teléfono' : createdUser ? 'Completar perfil' : 'Crear usuario'}</button>
          <button type="button" disabled={busy} onClick={onClose}>{createdUser ? 'Cerrar' : 'Cancelar'}</button>
        </div>
      </form>
    </dialog>
  );
}
