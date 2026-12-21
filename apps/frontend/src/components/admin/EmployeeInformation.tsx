import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createEmployeeRequestSchema, updateEmployeeRequestSchema, bindEmployeePhoneRequestSchema, type PublicUser } from '@checador/contracts';
import { ZodError } from 'zod';
import { ApiClientError } from '../../api/client';
import { createEmployee, listEmployees } from '../../api/employees';
import { getEmployee, updateEmployee, linkEmployee, setEmployeePhone, listSchedules, listZones, getScheduleAssignments, setEmployeeSchedule, setEmployeeZone } from '../../api/employeeManagement';
import { getEmployeeOvertime, getEmployeeOvertimeAuthorizationHistory, setEmployeeOvertimeAuthorization } from '../../api/overtime';
import { getOvertimeRate, settingsKeys } from '../../api/settings';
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

function minutesLabel(value: number | null) {
  if (value === null) return 'Sin límite';
  const hours = Math.floor(value / 60);
  return value % 60 === 0 ? `${hours} h` : `${hours} h ${value % 60} min`;
}

function splitPhoneValue(value: string | null | undefined) {
  const compact = (value ?? '').replace(/[^0-9+]/g, '');
  if (!compact) return { prefix: '+52', national: '' };
  if (compact.startsWith('+52')) return { prefix: '+52', national: compact.slice(3) };
  const digits = compact.replace(/^\+/, '');
  for (const prefixLength of [2, 1, 3]) {
    const national = digits.slice(prefixLength);
    if (national.length >= 7 && national.length <= 14) return { prefix: `+${digits.slice(0, prefixLength)}`, national };
  }
  return { prefix: compact.startsWith('+') ? `+${digits.slice(0, Math.min(3, digits.length))}` : '+52', national: compact.startsWith('+') ? digits.slice(Math.min(3, digits.length)) : digits };
}

export function EmployeeInformation({ user, onBusy, onDirtyChange }: { user: PublicUser; onBusy: (busy: boolean) => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [number, setNumber] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [hireDate, setHireDate] = useState<string | undefined>();
  const [socialSecurityNumber, setSocialSecurityNumber] = useState<string | undefined>();
  const [phone, setPhone] = useState('');
  const [phonePrefix, setPhonePrefix] = useState('+52');
  const [phoneNational, setPhoneNational] = useState('');
  const [phoneEditing, setPhoneEditing] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [identificationEditing, setIdentificationEditing] = useState(false);
  const [overtimeEditing, setOvertimeEditing] = useState(false);
  const [overtimeEnabledDraft, setOvertimeEnabledDraft] = useState(false);
  const [selected, setSelected] = useState('');
  const [schedule, setSchedule] = useState('');
  const [zone, setZone] = useState('');
  const inFlight = useRef(false);
  const [feedback, setFeedback] = useState('');
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const employees = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees, staleTime: 0, refetchOnWindowFocus: false });
  const linked = employees.data?.find(employee => employee.userId === user.id);
  const detail = useQuery({ queryKey: ['employees', 'detail', linked?.id], queryFn: () => getEmployee(linked!.id), enabled: Boolean(linked), refetchOnWindowFocus: false });
  const scheduleAssignments = useQuery({ queryKey: ['employees', 'schedule-history', linked?.id], queryFn: () => getScheduleAssignments(linked!.id), enabled: Boolean(linked), staleTime: 0, refetchOnWindowFocus: false });
  const schedules = useQuery({ queryKey: ['employee-management', 'schedules'], queryFn: listSchedules, enabled: Boolean(linked) });
  const zones = useQuery({ queryKey: ['employee-management', 'zones'], queryFn: listZones, enabled: Boolean(linked) });
  const overtime = useQuery({ queryKey: ['employees', 'overtime', linked?.id], queryFn: () => getEmployeeOvertime(linked!.id), enabled: Boolean(linked), staleTime: 0, refetchOnWindowFocus: false, retry: false });
  const overtimeAuthorizationHistory = useQuery({ queryKey: ['employees', 'overtime', 'authorization-history', linked?.id], queryFn: () => getEmployeeOvertimeAuthorizationHistory(linked!.id), enabled: Boolean(linked), staleTime: 0, refetchOnWindowFocus: false, retry: false });
  const overtimeRate = useQuery({ queryKey: settingsKeys.overtimeRate, queryFn: getOvertimeRate, enabled: Boolean(linked), staleTime: 0, refetchOnWindowFocus: false, retry: false });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['users'] }),
      client.invalidateQueries({ queryKey: ['employee-attendance'] }),
      client.invalidateQueries({ queryKey: ['admin-attendance'] }),
      client.invalidateQueries({ queryKey: ['employee-management', 'schedules'] }),
      client.invalidateQueries({ queryKey: ['employees', 'schedule-history'] }),
      client.invalidateQueries({ queryKey: ['employees', 'overtime', linked?.id] }),
      client.invalidateQueries({ queryKey: ['employees', 'overtime', 'authorization-history', linked?.id] }),
      client.invalidateQueries({ queryKey: settingsKeys.overtimeRate }),
    ]);
  };
  const mutation = useMutation({
    mutationFn: async (operation: () => Promise<string>) => operation(),
    onSuccess: (message) => {
      setFeedback(message);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setFeedback(''), 3000);
    },
    onSettled: async () => { try { await refresh(); } finally { inFlight.current = false; onBusy(false); } },
  });
  const run = (operation: () => Promise<string>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setFeedback(''); onBusy(true); mutation.mutate(operation);
  };
  const csrf = session!.csrfToken;
  const overtimeMutation = useMutation({
    mutationFn: (enabled: boolean) => setEmployeeOvertimeAuthorization(linked!.id, enabled, csrf),
    onSuccess: authorization => {
      setOvertimeEnabledDraft(authorization.overtimeEnabled);
      setOvertimeEditing(false);
      setFeedback('Autorización de horas extra guardada.');
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setFeedback(''), 3000);
    },
    onSettled: async () => { try { await refresh(); } finally { inFlight.current = false; onBusy(false); } },
  });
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
  const busy = mutation.isPending || overtimeMutation.isPending;
  useEffect(() => () => { if (feedbackTimer.current) clearTimeout(feedbackTimer.current); }, []);
  useEffect(() => {
    if (!overtimeEditing && overtime.data) setOvertimeEnabledDraft(overtime.data.authorized);
  }, [overtime.data?.authorized, overtimeEditing]);
  useEffect(() => {
    if (!onDirtyChange) return;
    const dirty = !linked
      ? Boolean(number || name || hireDate || socialSecurityNumber || selected)
      : identificationEditing
        && ((number !== null && number !== employee?.employeeNumber)
          || (name !== null && name !== employee?.fullName)
          || (hireDate !== undefined && hireDate !== (employee?.hireDate ?? ''))
          || (socialSecurityNumber !== undefined && socialSecurityNumber !== (employee?.socialSecurityNumber ?? '')))
        || (phoneEditing && `${phonePrefix}${phoneNational}` !== (employee?.phoneE164 ?? ''))
        || Boolean(schedule && schedule !== persistedScheduleValue)
        || Boolean(zone)
        || (overtimeEditing && overtime.data !== undefined && overtimeEnabledDraft !== overtime.data.authorized);
    onDirtyChange(dirty);
  }, [employee, hireDate, identificationEditing, linked, name, number, onDirtyChange, overtime.data, overtimeEditing, overtimeEnabledDraft, phoneEditing, phoneNational, phonePrefix, phone, schedule, selected, socialSecurityNumber, zone, persistedScheduleValue]);
  const saveOvertimeAuthorization = () => {
    if (!linked || inFlight.current || overtimeMutation.isPending) return;
    inFlight.current = true;
    setFeedback('');
    onBusy(true);
    overtimeMutation.mutate(overtimeEnabledDraft);
  };
  const form = (title: string, children: ReactNode, save: () => Promise<string>, label: string) => (
    <form className="employee-info-section" onSubmit={event => { event.preventDefault(); run(save); }}>
      <fieldset disabled={busy} className="create-user-fields employee-info-fields">
        <legend><span>{title}</span><button className="employee-info-inline-save" type="submit" title={label} aria-label={label}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button></legend>{children}
      </fieldset>
    </form>
  );
  const input = (label: string, value: string, set: (value: string) => void, maxLength: number, placeholder?: string) => (
    <label className="create-user-field">{label}<input value={value} onChange={event => set(label.startsWith('Nuevo teléfono') ? sanitizePhoneCapture(event.target.value) : event.target.value)} maxLength={maxLength} placeholder={placeholder} required inputMode={label.startsWith('Nuevo teléfono') ? 'tel' : undefined} pattern={label.startsWith('Nuevo teléfono') ? '[+0-9()\\s-]*' : undefined} /></label>
  );
  if (employees.isPending || (linked && detail.isPending)) return <p role="status">Cargando información laboral…</p>;
  if (employees.isError || (linked && detail.isError)) return <div role="alert"><p>No se pudo consultar el perfil laboral.</p><button type="button" onClick={() => { void employees.refetch(); if (linked) void detail.refetch(); }}>Reintentar</button></div>;

  return <div className="employee-information" aria-busy={busy}>
    <p className="create-user-field-hint">Cada sección se guarda por separado. Los cambios laborales no guardan los datos de cuenta.</p>
    {busy ? <p role="status">Guardando y actualizando información…</p> : null}
    {feedback ? <p role="status">{feedback}</p> : null}
    {mutation.isError || overtimeMutation.isError ? <p role="alert" className="create-user-error">{employeeErrorMessage(mutation.isError ? mutation.error : overtimeMutation.error)} Los cambios anteriores se conservan.</p> : null}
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
          {!identificationEditing ? <button type="button" className="employee-info-icon-button" title="Editar identificación laboral" aria-label="Editar identificación laboral" onClick={() => setIdentificationEditing(true)}><img src={editIcon} alt="" aria-hidden="true" /></button> : <button type="button" className="employee-info-inline-save" disabled={mutation.isPending} title="Guardar identificación" aria-label="Guardar identificación" onClick={() => { const form = document.getElementById('employee-identification-form'); if (form instanceof HTMLFormElement) form.requestSubmit(); }}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button>}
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
            <div className="employee-info-compact-field employee-info-phone-cell"><div className="employee-info-cell-heading"><span>Teléfono</span>{!phoneEditing ? <button type="button" className="employee-info-icon-button" title="Editar teléfono" aria-label="Editar teléfono" onClick={() => { const split = splitPhoneValue(employee.phoneE164); setPhonePrefix(split.prefix); setPhoneNational(split.national); setPhone(employee.phoneE164 ?? ''); setPhoneError(''); setPhoneEditing(true); }}><img src={editIcon} alt="" aria-hidden="true" /></button> : <button type="button" className="employee-info-inline-save" disabled={mutation.isPending} title="Guardar teléfono" aria-label="Guardar teléfono" onClick={() => {
              const normalizedPhone = `${phonePrefix}${phoneNational}`.trim();
              const value = bindEmployeePhoneRequestSchema.safeParse({ phone: normalizedPhone });
              const isInternational = /^\+[1-9]\d{7,14}$/.test(normalizedPhone);
              const isMexican = /^\+52\d{10}$/.test(normalizedPhone);
              if (!value.success || !isInternational || (normalizedPhone.startsWith('+52') && !isMexican)) { setPhoneError('Ingresa un teléfono válido con código de país. Para México usa +52 y 10 dígitos nacionales.'); return; }
              run(async () => { await setEmployeePhone(employee.id, value.data.phone, csrf); setPhone(''); setPhonePrefix('+52'); setPhoneNational(''); setPhoneError(''); setPhoneEditing(false); return 'Teléfono guardado.'; });
            }}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button>}</div>{!phoneEditing ? <div className="employee-info-phone-value"><output>{employee.phoneE164 ?? 'Sin teléfono registrado'}</output>{employee.phoneE164 ? <button type="button" className="employee-info-remove-phone" disabled={mutation.isPending} title="Retirar teléfono" aria-label="Retirar teléfono" onClick={() => run(async () => { await setEmployeePhone(employee.id, '', csrf); return 'Teléfono desvinculado.'; })}>×</button> : null}</div> : <div className="employee-info-phone-editor"><input aria-label="Lada internacional" value={phonePrefix} onChange={event => { const value = event.target.value.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, ''); setPhonePrefix(value.startsWith('+') ? value : `+${value}`); setPhoneError(''); }} onPaste={event => { event.preventDefault(); const value = event.clipboardData.getData('text').replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, ''); setPhonePrefix(value.startsWith('+') ? value : `+${value}`); }} maxLength={4} placeholder="+52" required inputMode="tel" /><input aria-label="Número nacional" value={phoneNational} onChange={event => { setPhoneNational(event.target.value.replace(/\D/g, '')); setPhoneError(''); }} onPaste={event => { event.preventDefault(); setPhoneNational(event.clipboardData.getData('text').replace(/\D/g, '')); setPhoneError(''); }} maxLength={phonePrefix === '+52' ? 10 : 14} placeholder="Número nacional" required inputMode="numeric" /><button type="button" className="employee-info-phone-cancel" title="Cancelar edición" aria-label="Cancelar edición" onClick={() => { setPhone(''); setPhonePrefix('+52'); setPhoneNational(''); setPhoneError(''); setPhoneEditing(false); }}>×</button></div>}{phoneError ? <p role="alert" className="create-user-error">{phoneError}</p> : null}</div>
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
      <section className="employee-info-edit-card employee-info-overtime-card" aria-labelledby="employee-overtime-title">
        <div className="employee-info-section-heading">
          <h3 id="employee-overtime-title">Horas extraordinarias</h3>
          {!overtimeEditing ? <button type="button" className="employee-info-icon-button" title="Editar autorización de horas extra" aria-label="Editar autorización de horas extra" disabled={busy || overtime.isPending} onClick={() => { setOvertimeEnabledDraft(overtime.data?.authorized ?? false); setOvertimeEditing(true); }}><img src={editIcon} alt="" aria-hidden="true" /></button> : <span className="employee-info-overtime-actions"><button type="button" className="employee-info-inline-save" title="Guardar autorización de horas extra" aria-label="Guardar autorización de horas extra" disabled={busy} onClick={saveOvertimeAuthorization}><img src={checkCircleIcon} alt="" aria-hidden="true" /></button><button type="button" className="employee-info-phone-cancel" title="Cancelar edición" aria-label="Cancelar edición" disabled={busy} onClick={() => { setOvertimeEnabledDraft(overtime.data?.authorized ?? false); setOvertimeEditing(false); }}>×</button></span>}
        </div>
        {overtime.isPending ? <p role="status">Consultando autorización…</p> : overtime.isError ? <p role="alert" className="create-user-error">No se pudo consultar la configuración de horas extra. <button type="button" onClick={() => void overtime.refetch()}>Reintentar</button></p> : <>
          <div className="employee-info-overtime-status"><span>Autorización</span><output>{overtime.data?.authorized ? 'Autorizado' : 'No autorizado'}</output></div>
          {overtimeEditing ? <label className="settings-toggle employee-info-overtime-toggle"><input type="checkbox" checked={overtimeEnabledDraft} onChange={event => setOvertimeEnabledDraft(event.target.checked)} />Permitir realizar horas extra</label> : null}
          <dl className="employee-info-overtime-summary">
            <div><dt>Límite diario</dt><dd>{overtime.data ? minutesLabel(overtime.data.dailyLimitMinutes) : 'No disponible'}</dd></div>
            <div><dt>Límite semanal</dt><dd>{overtime.data ? minutesLabel(overtime.data.weeklyLimitMinutes) : 'No disponible'}</dd></div>
            <div><dt>Horas realizadas esta semana</dt><dd>{overtime.data ? minutesLabel(overtime.data.weeklyConsumedMinutes) : 'No disponible'}</dd></div>
            <div><dt>Saldo semanal disponible</dt><dd>{overtime.data?.weeklyLimitMinutes === null ? 'Sin límite' : overtime.data ? minutesLabel(overtime.data.weeklyRemainingMinutes) : 'No disponible'}</dd></div>
          </dl>
          {!overtime.data?.authorized ? <p className="create-user-field-hint">La autorización no garantiza disponibilidad: también se requiere límite y tarifa vigentes.</p> : null}
          {overtimeRate.isSuccess && !overtimeRate.data ? <p className="create-user-field-hint">No existe una tarifa vigente; la autorización queda guardada, pero no habrá disponibilidad efectiva de horas extra.</p> : null}
          {overtimeRate.isError ? <p className="create-user-field-hint">No se pudo consultar la tarifa vigente.</p> : null}
          {overtimeAuthorizationHistory.isError ? <p className="create-user-field-hint">No se pudo consultar el historial de autorizaciones.</p> : <details className="employee-info-overtime-history"><summary>Ver historial de autorizaciones</summary>{overtimeAuthorizationHistory.isPending ? <p role="status">Cargando historial…</p> : overtimeAuthorizationHistory.data?.items.length ? <ul>{overtimeAuthorizationHistory.data.items.map(item => <li key={item.id}><span>{item.overtimeEnabled ? 'Autorizado' : 'No autorizado'}</span><span>{new Date(item.effectiveFrom).toLocaleString('es-MX')}</span></li>)}</ul> : <p>No hay versiones registradas.</p>}</details>}
        </>}
      </section>
      </div>
    </> : null}
  </div>;
}
