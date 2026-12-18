import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { createEmployeeRequestSchema, updateEmployeeRequestSchema, bindEmployeePhoneRequestSchema, type PublicUser } from '@checador/contracts';
import { ZodError } from 'zod';
import { ApiClientError } from '../../api/client';
import { createEmployee, listEmployees } from '../../api/employees';
import { getEmployee, updateEmployee, linkEmployee, setEmployeePhone, listSchedules, listZones, getScheduleAssignments, getEmployeeStatusHistory, getEmployeePhoneHistory, getEmployeeConfigurationSnapshot, getEmployeeZoneHistory, setEmployeeSchedule, setEmployeeZone } from '../../api/employeeManagement';
import { useAuth } from '../../auth/AuthContext';
import { SensitiveNssField } from './SensitiveNssField';
import { sanitizePhoneCapture } from '../forms/inputRestrictions';
import { CustomSelect } from '../forms/CustomSelect';

const laborStatusLabels = { ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' } as const;

function employeeErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.response.code === 'EMPLOYEE_NSS_CONFLICT') {
    return 'El NSS ya está registrado para otro trabajador. Ingresa un NSS distinto.';
  }
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof ZodError) return 'Revisa la fecha de contratación y el NSS antes de guardar.';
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
  const [selected, setSelected] = useState('');
  const [schedule, setSchedule] = useState('');
  const [zone, setZone] = useState('');
  const [historyOpen, setHistoryOpen] = useState({ status: false, phones: false, schedules: false, zones: false, configurations: false });
  const inFlight = useRef(false);
  const [feedback, setFeedback] = useState('');
  const employees = useQuery({ queryKey: ['employees', 'list'], queryFn: listEmployees, staleTime: 0, refetchOnWindowFocus: false });
  const linked = employees.data?.find(employee => employee.userId === user.id);
  const detail = useQuery({ queryKey: ['employees', 'detail', linked?.id], queryFn: () => getEmployee(linked!.id), enabled: Boolean(linked), refetchOnWindowFocus: false });
  const schedules = useQuery({ queryKey: ['employee-management', 'schedules'], queryFn: listSchedules, enabled: Boolean(linked) });
  const zones = useQuery({ queryKey: ['employee-management', 'zones'], queryFn: listZones, enabled: Boolean(linked) });
  const history = useQuery({ queryKey: ['employees', 'schedule-history', linked?.id], queryFn: () => getScheduleAssignments(linked!.id), enabled: Boolean(linked && historyOpen.schedules) });
  const statusHistory = useQuery({ queryKey: ['employees', 'status-history', linked?.id], queryFn: () => getEmployeeStatusHistory(linked!.id), enabled: Boolean(linked && historyOpen.status) });
  const phoneHistory = useQuery({ queryKey: ['employees', 'phone-history', linked?.id], queryFn: () => getEmployeePhoneHistory(linked!.id), enabled: Boolean(linked && historyOpen.phones) });
  const zoneHistory = useQuery({ queryKey: ['employees', 'zone-history', linked?.id], queryFn: () => getEmployeeZoneHistory(linked!.id), enabled: Boolean(linked && historyOpen.zones) });
  const configurationSnapshot = useQuery({ queryKey: ['employees', 'configuration-snapshot', linked?.id], queryFn: () => getEmployeeConfigurationSnapshot(linked!.id), enabled: Boolean(linked && historyOpen.configurations) });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['users'] }),
      client.invalidateQueries({ queryKey: ['employee-attendance'] }),
      client.invalidateQueries({ queryKey: ['admin-attendance'] }),
      client.invalidateQueries({ queryKey: ['employees', 'status-history'] }),
      client.invalidateQueries({ queryKey: ['employees', 'phone-history'] }),
      client.invalidateQueries({ queryKey: ['employees', 'schedule-history'] }),
      client.invalidateQueries({ queryKey: ['employees', 'zone-history'] }),
      client.invalidateQueries({ queryKey: ['employees', 'configuration-snapshot'] }),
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
  const form = (title: string, children: ReactNode, save: () => Promise<string>, label: string) => (
    <form className="employee-info-section" onSubmit={event => { event.preventDefault(); run(save); }}>
      <fieldset disabled={mutation.isPending} className="create-user-fields">
        <legend>{title}</legend>{children}
        <button className="employee-info-save" type="submit">{label}</button>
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
      <p>Estado laboral: <strong>{{ ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' }[employee.status]}</strong>. Se modifica desde Administrar acceso.</p>
      {form('Identificación laboral', <>
        <p>Número actual: {employee.employeeNumber}<br />Nombre completo: {employee.fullName}</p>
        {input('Número de empleado', number ?? employee.employeeNumber, setNumber, 40)}
        {input('Nombre completo', name ?? employee.fullName, setName, 160)}
        <label className="create-user-field">Fecha de contratación (opcional)<input type="date" value={hireDate ?? employee.hireDate ?? ''} onChange={event => setHireDate(event.target.value)} /><span className="create-user-field-hint">Fecha local en formato YYYY-MM-DD. Déjala vacía para eliminarla al guardar.</span></label>
        {employee.socialSecurityNumber !== undefined ? <SensitiveNssField id="edit-employee-social-security-number" label="Número de seguridad social (NSS)" value={socialSecurityNumber ?? employee.socialSecurityNumber ?? ''}
          onChange={setSocialSecurityNumber} hint="Exactamente 11 dígitos. Déjalo vacío para eliminarlo al guardar." resetKey={`${user.id}-${employee.id}`} /> : null}
        <p className="create-user-field-hint">El nombre laboral es independiente del nombre de la cuenta.</p>
      </>, async () => {
        const changes = {
          employeeNumber: number ?? employee.employeeNumber,
          fullName: name ?? employee.fullName,
          ...(hireDate !== undefined ? { hireDate: hireDate || null } : {}),
          ...(socialSecurityNumber !== undefined ? { socialSecurityNumber: socialSecurityNumber || null } : {}),
        };
        await updateEmployee(employee.id, updateEmployeeRequestSchema.parse(changes), csrf);
        setNumber(null); setName(null); setHireDate(undefined); setSocialSecurityNumber(undefined); return 'Identificación laboral guardada.';
      }, 'Guardar identificación')}
      {form('Teléfono', <>
        <p>Vigente: {employee.phoneE164 ?? 'Sin teléfono vinculado'}</p>
        {input('Nuevo teléfono con código de país', phone, setPhone, 32, 'Ej. +52 55 1234 5678')}
        <p className="create-user-field-hint">Un teléfono vigente por trabajador; la unicidad y normalización se validan en el servidor.</p>
        {employee.phoneE164 ? <button type="button" onClick={() => run(async () => { await setEmployeePhone(employee.id, '', csrf); setPhone(''); return 'Teléfono desvinculado.'; })}>Retirar teléfono vigente</button> : null}
      </>, async () => { const value = bindEmployeePhoneRequestSchema.parse({ phone }); await setEmployeePhone(employee.id, value.phone, csrf); setPhone(''); return 'Teléfono guardado.'; }, 'Guardar teléfono')}
      <section className="employee-info-section"><h3>Horario laboral</h3><p>Vigente: {employee.currentSchedule?.name ?? 'Sin horario asignado'}</p>
        {schedules.isPending ? <p>Cargando horarios…</p> : schedules.isError ? <p role="alert">No se pudieron consultar horarios. <button type="button" onClick={() => void schedules.refetch()}>Reintentar</button></p> : form('Asignación', <>
          <label className="create-user-roles">Horario<CustomSelect required value={schedule} onChange={setSchedule} options={[{ value: '', label: 'Selecciona una opción' }, { value: 'remove', label: 'Sin horario (retirar asignación)' }, ...(schedules.data?.filter(s => s.currentVersion?.enabled).map(s => ({ value: s.id, label: s.currentVersion?.name ?? 'Horario' })) ?? [])]} /></label>
          {!schedules.data?.some(s => s.currentVersion?.enabled) ? <p>No hay horarios habilitados. Su creación se realiza fuera de este modal.</p> : null}
          <p className="create-user-field-hint">El servidor determina la vigencia. Una modificación puede aplicar desde el día siguiente.</p>
        </>, async () => { const latest = (await getScheduleAssignments(employee.id)).items[0]; if (latest && latest.scheduleId === (schedule === 'remove' ? null : schedule)) return `La asignación ya está registrada desde ${latest.effectiveFromDate}.`; const result = await setEmployeeSchedule(employee.id, schedule === 'remove' ? '' : schedule, csrf); return `Asignación guardada. Vigente desde ${result.effectiveFromDate}.`; }, 'Guardar asignación')}
      </section>
      <section className="employee-info-section"><h3>Zonas autorizadas</h3>
        {employee.authorizedZones.length ? <ul>{employee.authorizedZones.map(z => <li key={z.zoneId}>{z.name} <button type="button" disabled={mutation.isPending} onClick={() => run(async () => { await setEmployeeZone(employee.id, z.zoneId, false, csrf); return 'Autorización de zona retirada.'; })}>Retirar</button></li>)}</ul> : <p>Sin zonas autorizadas.</p>}
        {zones.isPending ? <p>Cargando zonas…</p> : zones.isError ? <p role="alert">No se pudieron consultar zonas. <button type="button" onClick={() => void zones.refetch()}>Reintentar</button></p> : form('Autorizar zona', <label className="create-user-roles">Zona<CustomSelect value={zone} required onChange={setZone} options={[{ value: '', label: 'Selecciona una zona' }, ...(zones.data?.filter(z => z.currentVersion?.enabled && !employee.authorizedZones.some(a => a.zoneId === z.id)).map(z => ({ value: z.id, label: z.currentVersion?.name ?? 'Zona' })) ?? [])]} />{!zones.data?.some(z => z.currentVersion?.enabled) ? <p>No hay zonas habilitadas. Su creación se realiza fuera de este modal.</p> : null}</label>, async () => { await setEmployeeZone(employee.id, zone, true, csrf); setZone(''); return 'Zona autorizada.'; }, 'Autorizar zona')}
      </section>
      <section className="employee-info-section employee-history-section">
        <h3>Historial laboral</h3>
        <p className="create-user-field-hint">Los registros son informativos y de sólo lectura. Las fechas se muestran en el formato recibido por el servidor.</p>
        <details onToggle={(event) => setHistoryOpen(current => ({ ...current, status: event.currentTarget.open }))}>
          <summary>Estados laborales</summary>
          {statusHistory.isPending ? <p role="status">Cargando estados…</p> : statusHistory.isError ? <p role="alert">No se pudo consultar el historial de estados. <button type="button" onClick={() => void statusHistory.refetch()}>Reintentar</button></p> : statusHistory.data?.items.length ? <ul>{statusHistory.data.items.map(item => <li key={item.id}><strong>{{ ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' }[item.status]}</strong>{item.previousStatus ? ` · antes: ${{ ACTIVE: 'Activo', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo' }[item.previousStatus]}` : ''} · vigente desde {item.effectiveFrom}{item.reason ? ` · motivo: ${item.reason}` : ''}</li>)}</ul> : <p role="status">No hay estados laborales registrados.</p>}
        </details>
        <details onToggle={(event) => setHistoryOpen(current => ({ ...current, phones: event.currentTarget.open }))}>
          <summary>Teléfonos</summary>
          {phoneHistory.isPending ? <p role="status">Cargando teléfonos…</p> : phoneHistory.isError ? <p role="alert">No se pudo consultar el historial de teléfonos. <button type="button" onClick={() => void phoneHistory.refetch()}>Reintentar</button></p> : phoneHistory.data?.items.length ? <ul>{phoneHistory.data.items.map(item => <li key={item.id}><strong>{item.action === 'BIND' ? 'Vinculado' : 'Desvinculado'}</strong> · {item.phoneE164} · vigente desde {item.effectiveFrom}</li>)}</ul> : <p role="status">No hay teléfonos registrados.</p>}
        </details>
        <details onToggle={(event) => setHistoryOpen(current => ({ ...current, schedules: event.currentTarget.open }))}>
          <summary>Horarios asignados</summary>
          {history.isPending ? <p role="status">Cargando asignaciones…</p> : history.isError ? <p role="alert">No se pudieron consultar las asignaciones. <button type="button" onClick={() => void history.refetch()}>Reintentar</button></p> : history.data?.items.length ? <ul>{history.data.items.map(item => <li key={item.id}><strong>{item.action === 'UNASSIGN' ? 'Retirado' : 'Asignado'}</strong> · {item.action === 'UNASSIGN' ? 'Sin horario' : schedules.data?.find(scheduleItem => scheduleItem.id === item.scheduleId)?.currentVersion?.name ?? 'Horario asignado'} · vigente desde {item.effectiveFromDate}</li>)}</ul> : <p role="status">No hay asignaciones de horario registradas.</p>}
        </details>
        <details onToggle={(event) => setHistoryOpen(current => ({ ...current, zones: event.currentTarget.open }))}>
          <summary>Zonas autorizadas</summary>
          {zoneHistory.isPending ? <p role="status">Cargando zonas…</p> : zoneHistory.isError ? <p role="alert">No se pudo consultar el historial de zonas. <button type="button" onClick={() => void zoneHistory.refetch()}>Reintentar</button></p> : zoneHistory.data?.items.length ? <ul>{zoneHistory.data.items.map(item => <li key={item.id}><strong>{item.action === 'GRANT' ? 'Autorizada' : 'Retirada'}</strong> · {zones.data?.find(zoneItem => zoneItem.id === item.zoneId)?.currentVersion?.name ?? 'Zona registrada'} · vigente desde {item.effectiveFrom}</li>)}</ul> : <p role="status">No hay asignaciones de zonas registradas.</p>}
        </details>
        <details onToggle={(event) => setHistoryOpen(current => ({ ...current, configurations: event.currentTarget.open }))}>
          <summary>Configuración laboral</summary>
          {configurationSnapshot.isPending ? <p role="status">Cargando configuración…</p> : configurationSnapshot.isError ? <p role="alert">No se pudo consultar la configuración laboral. <button type="button" onClick={() => void configurationSnapshot.refetch()}>Reintentar</button></p> : configurationSnapshot.data ? <div className="employee-history-snapshot"><p>Instantánea vigente al: {configurationSnapshot.data.at}</p><p>Estado: {configurationSnapshot.data.status ? laborStatusLabels[configurationSnapshot.data.status.status] : 'Sin estado'}</p><p>Teléfono: {configurationSnapshot.data.phone?.phoneE164 ?? 'Sin teléfono'}</p><p>Horario asignado: {configurationSnapshot.data.scheduleAssignment ? schedules.data?.find(scheduleItem => scheduleItem.id === configurationSnapshot.data.scheduleAssignment?.scheduleId)?.currentVersion?.name ?? 'Asignado' : 'Sin horario'}</p><p>Zonas asignadas: {configurationSnapshot.data.zoneAssignments.length}</p><p className="create-user-field-hint">El backend expone esta instantánea temporal; no existe una colección histórica de configuraciones para editar desde este modal.</p></div> : <p role="status">No hay configuración laboral disponible.</p>}
        </details>
      </section>
    </> : null}
  </div>;
}
