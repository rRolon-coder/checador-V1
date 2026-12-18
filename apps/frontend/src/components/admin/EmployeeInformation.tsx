import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { createEmployeeRequestSchema, updateEmployeeRequestSchema, bindEmployeePhoneRequestSchema, type PublicUser } from '@checador/contracts';
import { ZodError } from 'zod';
import { ApiClientError } from '../../api/client';
import { createEmployee, listEmployees } from '../../api/employees';
import { getEmployee, updateEmployee, linkEmployee, setEmployeePhone, listSchedules, listZones, getScheduleAssignments, setEmployeeSchedule, setEmployeeZone } from '../../api/employeeManagement';
import { useAuth } from '../../auth/AuthContext';
import { SensitiveNssField } from './SensitiveNssField';
import { sanitizePhoneCapture } from '../forms/inputRestrictions';
import { CustomSelect } from '../forms/CustomSelect';
import checkCircleIcon from '../../assets/icons/figma/clarity-check-circle-line.svg';
import editIcon from '../../assets/icons/Accions/boxicons_edit-alt-filled.svg';

function employeeErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.response.code === 'EMPLOYEE_NSS_CONFLICT') {
    return 'El NSS ya está registrado para otro trabajador. Ingresa un NSS distinto.';
  }
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof ZodError) return 'Revisa los datos del formulario antes de guardar.';
  return 'No se pudo confirmar la operación. Revisa los datos actualizados antes de reintentar.';
}

export function EmployeeInformation({ user, onBusy }: { user: PublicUser; onBusy: (busy: boolean) => void }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [number, setNumber] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [hireDate, setHireDate] = useState<string | undefined>();
  const [socialSecurityNumber, setSocialSecurityNumber] = useState<string | undefined>();
  const [phone, setPhone] = useState('');
  const [phoneEditing, setPhoneEditing] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [identificationEditing, setIdentificationEditing] = useState(false);
  const [selected, setSelected] = useState('');
  const [schedule, setSchedule] = useState('');
  const [zone, setZone] = useState('');
  const inFlight = useRef(false);
  const [feedback, setFeedback] = useState('');
  const employees = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees, staleTime: 0, refetchOnWindowFocus: false });
  const linked = employees.data?.find(employee => employee.userId === user.id);
  const detail = useQuery({ queryKey: ['employees', 'detail', linked?.id], queryFn: () => getEmployee(linked!.id), enabled: Boolean(linked), refetchOnWindowFocus: false });
  const scheduleAssignments = useQuery({ queryKey: ['employees', 'schedule-history', linked?.id], queryFn: () => getScheduleAssignments(linked!.id), enabled: Boolean(linked), staleTime: 0, refetchOnWindowFocus: false });
  const schedules = useQuery({ queryKey: ['employee-management', 'schedules'], queryFn: listSchedules, enabled: Boolean(linked) });
  const zones = useQuery({ queryKey: ['employee-management', 'zones'], queryFn: listZones, enabled: Boolean(linked) });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['users'] }),
      client.invalidateQueries({ queryKey: ['employee-attendance'] }),
      client.invalidateQueries({ queryKey: ['admin-attendance'] }),
      client.invalidateQueries({ queryKey: ['employee-management', 'schedules'] }),
      client.invalidateQueries({ queryKey: ['employees', 'schedule-history'] }),
    ]);
  };
  const mutation = useMutation({
    mutationFn: async (operation: () => Promise<string>) => operation(),
    onSuccess: (message) => setFeedback(message),
    onSettled: async () => { try { await refresh(); } finally { inFlight.current = false; onBusy(false); } },
  });
  const run = (operation: () => Promise<string>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setFeedback(''); onBusy(true); mutation.mutate(operation);
  };
  const csrf = session!.csrfToken;
  const employee = detail.data;
  const latestScheduleAssignment = scheduleAssignments.data?.items[0];
  const programmedSchedule = employee && latestScheduleAssignment && latestScheduleAssignment.scheduleId !== employee.currentSchedule?.scheduleId
    ? latestScheduleAssignment : null;
  const persistedScheduleValue = programmedSchedule
    ? programmedSchedule.scheduleId ?? 'remove'
    : employee?.currentSchedule?.scheduleId ?? '';
  const selectedScheduleId = schedule || persistedScheduleValue;
  const selectedSchedule = selectedScheduleId && selectedScheduleId !== 'remove'
    ? schedules.data?.find(item => item.id === selectedScheduleId)?.currentVersion
    : undefined;
  const mealRanges = [...new Set((selectedSchedule?.days ?? []).filter(day => day.isWorkday && day.mealStartTime && day.mealEndTime).map(day => `${day.mealStartTime} – ${day.mealEndTime}`))];
  const mealSchedule = mealRanges.length === 1 ? mealRanges[0] : mealRanges.length > 1 ? 'Varía según el día' : 'Sin horario de comida';
  const form = (title: string, children: ReactNode, save: () => Promise<string>, label: string) => (
    <form className="employee-info-section" onSubmit={event => { event.preventDefault(); run(save); }}>
      <fieldset disabled={mutation.isPending} className="create-user-fields employee-info-fields">
        <legend><span>{title}</span><button className="employee-info-inline-save" type="submit" title={label} aria-label={label}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button></legend>{children}
      </fieldset>
    </form>
  );
  const input = (label: string, value: string, set: (value: string) => void, maxLength: number, placeholder?: string) => (
    <label className="create-user-field">{label}<input value={value} onChange={event => set(label.startsWith('Nuevo teléfono') ? sanitizePhoneCapture(event.target.value) : event.target.value)} maxLength={maxLength} placeholder={placeholder} required inputMode={label.startsWith('Nuevo teléfono') ? 'tel' : undefined} pattern={label.startsWith('Nuevo teléfono') ? '[+0-9()\\s-]*' : undefined} /></label>
  );
  if (employees.isPending || (linked && detail.isPending)) return <p role="status">Cargando información laboral…</p>;
  if (employees.isError || (linked && detail.isError)) return <div role="alert"><p>No se pudo consultar el perfil laboral.</p><button type="button" onClick={() => { void employees.refetch(); if (linked) void detail.refetch(); }}>Reintentar</button></div>;

  return <div className="employee-information" aria-busy={mutation.isPending}>
    <p className="create-user-field-hint">Cada sección se guarda por separado. Los cambios laborales no guardan los datos de cuenta.</p>
    {mutation.isPending ? <p role="status">Guardando y actualizando información…</p> : null}
    {feedback ? <p role="status">{feedback}</p> : null}
    {mutation.isError ? <p role="alert" className="create-user-error">{employeeErrorMessage(mutation.error)} Los cambios anteriores se conservan.</p> : null}
    {!linked ? <>
      <p>Esta cuenta no tiene un perfil laboral vinculado.</p>
      {form('Crear perfil laboral', <>
        {input('Número de empleado', number ?? '', setNumber, 40, 'Ej. EMP001')}
        <p className="create-user-field-hint">Identificador laboral único, de 1 a 40 caracteres.</p>
        {input('Nombre completo', name ?? '', setName, 160)}
        <label className="create-user-field">Fecha de contratación (opcional)<input type="date" value={hireDate ?? ''} onChange={event => setHireDate(event.target.value)} /><span className="create-user-field-hint">Fecha local en formato YYYY-MM-DD.</span></label>
        <SensitiveNssField id="create-employee-social-security-number" label="Número de seguridad social (NSS, opcional)" value={socialSecurityNumber ?? ''}
          onChange={setSocialSecurityNumber} hint="Exactamente 11 dígitos. Conserva los ceros iniciales." resetKey={`${user.id}-new-employee`} />
      </>, async () => {
        const input = createEmployeeRequestSchema.parse({
          employeeNumber: number, fullName: name, userId: user.id,
          ...(hireDate ? { hireDate } : {}),
          ...(socialSecurityNumber ? { socialSecurityNumber } : {}),
        });
        const existing = (await listEmployees()).find(item => item.userId === user.id);
        if (existing) { setNumber(null); setName(null); return 'La cuenta ya tiene un perfil vinculado. Se actualizó la información.'; }
        await createEmployee(input, csrf); setNumber(null); setName(null); setHireDate(undefined); setSocialSecurityNumber(undefined); return 'Perfil laboral creado y vinculado. Puedes configurar las demás secciones.';
      }, 'Crear perfil')}
      {form('Vincular perfil existente', <label className="create-user-roles">Perfil sin cuenta
        <CustomSelect required value={selected} onChange={setSelected} options={[{ value: '', label: 'Selecciona un perfil' }, ...(employees.data?.filter(item => item.userId === null).map(item => ({ value: item.id, label: `${item.employeeNumber} · ${item.fullName}` })) ?? [])]} />
        {!employees.data?.some(item => item.userId === null) ? <p>No hay perfiles sin cuenta disponibles.</p> : null}
      </label>, async () => {
        const all = await listEmployees();
        if (all.some(item => item.userId === user.id)) return 'La cuenta ya tiene un perfil vinculado. Se actualizó la información.';
        const candidate = await getEmployee(selected);
        if (candidate.userId !== null) throw new ApiClientError(409, { code: 'PROFILE_NOT_AVAILABLE', message: 'El perfil seleccionado ya está vinculado a otra cuenta. Actualiza la selección.', requestId: 'local' });
        await linkEmployee(selected, user.id, csrf); return 'Perfil laboral vinculado.';
      }, 'Vincular perfil')}
    </> : employee ? <>
      <section className="employee-info-section employee-info-identification">
        <div className="employee-info-section-heading">
          <h3>Identificación laboral</h3>
          {!identificationEditing ? <button type="button" className="employee-info-icon-button" title="Editar identificación laboral" aria-label="Editar identificación laboral" onClick={() => setIdentificationEditing(true)}><img src={editIcon} alt="" aria-hidden="true" /></button> : <button type="button" className="employee-info-inline-save" disabled={mutation.isPending} title="Guardar identificación" aria-label="Guardar identificación" onClick={() => { document.getElementById('employee-identification-form')?.requestSubmit(); }}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button>}
        </div>
        <form id="employee-identification-form" onSubmit={event => { event.preventDefault(); run(async () => {
          const changes = {
            employeeNumber: number ?? employee.employeeNumber,
            fullName: name ?? employee.fullName,
            ...(hireDate !== undefined ? { hireDate: hireDate || null } : {}),
            ...(socialSecurityNumber !== undefined ? { socialSecurityNumber: socialSecurityNumber || null } : {}),
          };
          await updateEmployee(employee.id, updateEmployeeRequestSchema.parse(changes), csrf);
          setNumber(null); setName(null); setHireDate(undefined); setSocialSecurityNumber(undefined); setIdentificationEditing(false); return 'Identificación laboral guardada.';
        }); }}>
          <fieldset disabled={mutation.isPending} className="employee-info-identification-grid">
            <div className="employee-info-compact-field"><span>Número de trabajador</span>{identificationEditing ? <input aria-label="Número de trabajador" value={number ?? employee.employeeNumber} onChange={event => setNumber(event.target.value)} maxLength={40} required /> : <output>{employee.employeeNumber}</output>}</div>
            <div className="employee-info-compact-field"><span>Nombre completo</span>{identificationEditing ? <input aria-label="Nombre completo" value={name ?? employee.fullName} onChange={event => setName(event.target.value)} maxLength={160} required /> : <output>{employee.fullName}</output>}</div>
            <div className="employee-info-compact-field"><span>Fecha de contratación</span>{identificationEditing ? <input aria-label="Fecha de contratación (opcional)" type="date" value={hireDate ?? employee.hireDate ?? ''} onChange={event => setHireDate(event.target.value)} /> : <output>{employee.hireDate ?? 'Sin fecha registrada'}</output>}</div>
            {employee.socialSecurityNumber !== undefined ? <div className="employee-info-compact-field"><span>Número de seguridad social (NSS)</span>{identificationEditing ? <SensitiveNssField id="edit-employee-social-security-number" label="NSS" value={socialSecurityNumber ?? employee.socialSecurityNumber ?? ''} onChange={setSocialSecurityNumber} hint="11 dígitos; déjalo vacío para eliminarlo." resetKey={`${user.id}-${employee.id}`} /> : <output>{employee.socialSecurityNumber ? '•••••••••••' : 'No capturado'}</output>}</div> : null}
            <div className="employee-info-compact-field employee-info-phone-cell"><div className="employee-info-cell-heading"><span>Teléfono</span>{!phoneEditing ? <button type="button" className="employee-info-icon-button" title="Editar teléfono" aria-label="Editar teléfono" onClick={() => { setPhone(employee.phoneE164 ?? ''); setPhoneError(''); setPhoneEditing(true); }}><img src={editIcon} alt="" aria-hidden="true" /></button> : <button type="button" className="employee-info-inline-save" disabled={mutation.isPending} title="Guardar teléfono" aria-label="Guardar teléfono" onClick={() => {
              const value = bindEmployeePhoneRequestSchema.safeParse({ phone });
              const normalizedPhone = phone.trim();
              const isInternational = /^\+[1-9]\d{7,14}$/.test(normalizedPhone);
              const isMexican = /^\+52\d{10}$/.test(normalizedPhone);
              if (!value.success || !isInternational || (normalizedPhone.startsWith('+52') && !isMexican)) { setPhoneError('Ingresa un teléfono válido con código de país. Para México usa +52 y 10 dígitos nacionales.'); return; }
              run(async () => { await setEmployeePhone(employee.id, value.data.phone, csrf); setPhone(''); setPhoneError(''); setPhoneEditing(false); return 'Teléfono guardado.'; });
            }}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button>}</div>{!phoneEditing ? <div className="employee-info-phone-value"><output>{employee.phoneE164 ?? 'Sin teléfono registrado'}</output>{employee.phoneE164 ? <button type="button" className="employee-info-remove-phone" disabled={mutation.isPending} title="Retirar teléfono" aria-label="Retirar teléfono" onClick={() => run(async () => { await setEmployeePhone(employee.id, '', csrf); return 'Teléfono desvinculado.'; })}>×</button> : null}</div> : <div className="employee-info-phone-editor"><input aria-label="Teléfono con código de país" value={phone} onChange={event => { setPhone(sanitizePhoneCapture(event.target.value)); setPhoneError(''); }} onPaste={event => { event.preventDefault(); setPhone(sanitizePhoneCapture(event.clipboardData.getData('text'))); }} maxLength={16} placeholder="Ej. +525512345678" required inputMode="tel" /><button type="button" className="employee-info-phone-cancel" title="Cancelar edición" aria-label="Cancelar edición" onClick={() => { setPhone(''); setPhoneError(''); setPhoneEditing(false); }}>×</button></div>}{phoneError ? <p role="alert" className="create-user-error">{phoneError}</p> : null}</div>
            <div className="employee-info-compact-field"><span>Estado laboral</span><output>{{ ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' }[employee.status]}</output></div>
          </fieldset>
        </form>
        {identificationEditing ? <p className="create-user-field-hint employee-info-editing-hint">El nombre laboral es independiente del nombre visible de la cuenta. La fecha vacía elimina el valor guardado.</p> : null}
      </section>
      <div className="employee-info-edit-grid">
      <section className="employee-info-edit-card">
        {schedules.isPending ? <p>Cargando horarios…</p> : schedules.isError ? <p role="alert">No se pudieron consultar horarios. <button type="button" onClick={() => void schedules.refetch()}>Reintentar</button></p> : form('Horario laboral', <>
          <label className="create-user-roles"><span className="employee-info-visually-hidden">Horario laboral</span><CustomSelect required value={schedule || persistedScheduleValue} onChange={setSchedule} options={[{ value: '', label: 'Selecciona una opción' }, { value: 'remove', label: 'Sin horario (retirar asignación)' }, ...(schedules.data?.filter(s => s.currentVersion?.enabled).map(s => ({ value: s.id, label: s.currentVersion?.name ?? 'Horario' })) ?? [])]} /></label>
          {programmedSchedule ? <p className="create-user-field-hint">Cambio programado desde {programmedSchedule.effectiveFromDate}: {programmedSchedule.scheduleId ? schedules.data?.find(item => item.id === programmedSchedule.scheduleId)?.currentVersion?.name ?? 'Horario seleccionado' : 'sin horario'}.</p> : null}
          <div className="employee-info-meal"><span>Horario de comida</span><output>{mealSchedule}</output></div>
          {!schedules.data?.some(s => s.currentVersion?.enabled) ? <p>No hay horarios habilitados. Su creación se realiza fuera de este modal.</p> : null}
          <p className="create-user-field-hint">El servidor determina la vigencia. Una modificación puede aplicar desde el día siguiente.</p>
        </>, async () => { const nextSchedule = schedule || persistedScheduleValue || ''; const latest = (await getScheduleAssignments(employee.id)).items[0]; if (latest && latest.scheduleId === (nextSchedule === 'remove' ? null : nextSchedule)) return `La asignación ya está registrada desde ${latest.effectiveFromDate}.`; const result = await setEmployeeSchedule(employee.id, nextSchedule === 'remove' ? '' : nextSchedule, csrf); setSchedule(''); return `Asignación guardada. ${result.effectiveFromDate > new Date().toISOString().slice(0, 10) ? 'Programada' : 'Vigente'} desde ${result.effectiveFromDate}.`; }, 'Guardar horario')}
      </section>
      <section className="employee-info-edit-card">
        {zones.isPending ? <p>Cargando zonas…</p> : zones.isError ? <p role="alert">No se pudieron consultar zonas. <button type="button" onClick={() => void zones.refetch()}>Reintentar</button></p> : <>{form('Zonas autorizadas', <label className="create-user-roles"><span className="employee-info-visually-hidden">Agregar zona nueva</span><CustomSelect value={zone} required onChange={setZone} options={[{ value: '', label: 'Agregar zona nueva' }, ...(zones.data?.filter(z => z.currentVersion?.enabled && !employee.authorizedZones.some(a => a.zoneId === z.id)).map(z => ({ value: z.id, label: z.currentVersion?.name ?? 'Zona' })) ?? [])]} />{!zones.data?.some(z => z.currentVersion?.enabled) ? <p>No hay zonas habilitadas. Su creación se realiza fuera de este modal.</p> : null}</label>, async () => { await setEmployeeZone(employee.id, zone, true, csrf); setZone(''); return 'Zona autorizada.'; }, 'Guardar zona')}{employee.authorizedZones.length ? <ul>{employee.authorizedZones.map(z => <li key={z.zoneId}><span>{z.name}</span><button type="button" className="employee-info-remove-zone" disabled={mutation.isPending} title={`Retirar zona ${z.name}`} aria-label={`Retirar zona ${z.name}`} onClick={() => { if (window.confirm(`¿Retirar la zona ${z.name}?`)) run(async () => { await setEmployeeZone(employee.id, z.zoneId, false, csrf); return 'Autorización de zona retirada.'; }); }}>×</button></li>)}</ul> : <p>Sin zonas autorizadas.</p>}</>}
      </section>
      </div>
    </> : null}
  </div>;
}
