import { useEffect, useRef, useState } from 'react';
import type { ScheduleVersion } from '@checador/contracts';
import { scheduleDraft, validateSchedule, weekdayNames } from './scheduleForm';
import { useSaveSchedule, useDeactivateSchedule, useScheduleDetails, scheduleError } from './useSchedules';
import '../admin/CreateUserModal.css';
import '../admin/EditUserModal.css';
import { ConfirmationModal } from '../feedback/ConfirmationModal';

function hasUniformHours(days: ReturnType<typeof scheduleDraft>) {
  const workdays = days.filter(day => day.isWorkday);
  return workdays.length > 0 && workdays.every(day => day.startTime === workdays[0]?.startTime && day.endTime === workdays[0]?.endTime);
}

function ScheduleForm({ id, initial, onSaved, onBusy, onClose }: {
  id: string | null; initial?: ScheduleVersion | undefined;
  onSaved: (version: ScheduleVersion) => void; onBusy: (busy: boolean) => void; onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [days, setDays] = useState(() => scheduleDraft(initial));
  const [sameHours, setSameHours] = useState(() => hasUniformHours(scheduleDraft(initial)));
  const [uniformStart, setUniformStart] = useState(() => scheduleDraft(initial).find(day => day.isWorkday)?.startTime ?? '');
  const [uniformEnd, setUniformEnd] = useState(() => scheduleDraft(initial).find(day => day.isWorkday)?.endTime ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const inFlight = useRef(false);
  const save = useSaveSchedule(id);
  const deactivate = useDeactivateSchedule(id ?? '');
  const pending = save.isPending || deactivate.isPending;
  return <><form onSubmit={event => {
    event.preventDefault();
    if (inFlight.current) return;
    const daysForSubmit = sameHours
      ? days.map(day => day.isWorkday ? { ...day, startTime: uniformStart, endTime: uniformEnd } : day)
      : days;
    const parsed = validateSchedule(name, enabled, daysForSubmit);
    if (!parsed.success) {
      setError('Revisa el nombre (1 a 120 caracteres) y las horas: cada día laboral requiere entrada y salida, con salida posterior a la entrada.'); return;
    }
    setError(null); inFlight.current = true; onBusy(true);
    if (id && initial?.enabled && !enabled) {
      inFlight.current = false; onBusy(false); setConfirmDeactivate(true); return;
    }
    save.mutate(parsed.data, {
      onSuccess: onSaved,
      onSettled: () => { inFlight.current = false; onBusy(false); },
    });
  }} aria-busy={pending}>
    <fieldset className="create-user-fields" disabled={pending}>
      <legend className="create-user-sr-only">Datos del horario</legend>
      <label className="create-user-field">Nombre del horario<input autoFocus value={name} required maxLength={120} onChange={event => setName(event.target.value)} /></label>
      {id ? <label className="edit-user-switch"><input role="switch" type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /><span className="edit-user-switch-track" aria-hidden="true" /><span>Horario habilitado</span></label> : null}
      <p className="create-user-field-hint">Marca los días laborales e indica sus horas. Los días no laborales se envían sin horas. No se admiten intervalos que crucen medianoche.</p>
      <label className="settings-check-option"><input type="checkbox" checked={sameHours} onChange={event => { const enabledSame = event.target.checked; setSameHours(enabledSame); if (enabledSame) { const source = days.find(day => day.isWorkday); setUniformStart(source?.startTime ?? ''); setUniformEnd(source?.endTime ?? ''); } }} /><span>Aplicar las mismas horas a todos los días seleccionados</span></label>
      <div className="schedule-day-picker" role="group" aria-label="Días laborales">
        {days.map((day, index) => { const weekdayName = weekdayNames[index] ?? `Día ${day.weekday}`; return <button type="button" className={day.isWorkday ? 'is-selected' : ''} aria-pressed={day.isWorkday} aria-label={weekdayName} key={day.weekday} onClick={() => setDays(days.map((value, i) => i === index ? { ...value, isWorkday: !value.isWorkday } : value))}>{weekdayName.slice(0, 3)}</button>; })}
      </div>
      {sameHours ? <div className="schedule-uniform-fields"><label className="create-user-field">Hora de entrada<input aria-label="Hora de entrada" type="time" required value={uniformStart} onChange={event => setUniformStart(event.target.value)} /></label><label className="create-user-field">Hora de salida<input aria-label="Hora de salida" type="time" required value={uniformEnd} onChange={event => setUniformEnd(event.target.value)} /></label></div> : <div className="schedule-custom-fields"><div className="schedule-custom-heading" aria-hidden="true"><span>Día</span><span>Entrada</span><span>Salida</span></div>{days.filter(day => day.isWorkday).map(day => <div className="schedule-custom-row" key={day.weekday}><span>{weekdayNames[day.weekday - 1]}</span><input aria-label={`Entrada ${weekdayNames[day.weekday - 1]}`} type="time" required value={day.startTime ?? ''} onChange={event => setDays(days.map(value => value.weekday === day.weekday ? { ...value, startTime: event.target.value } : value))} /><input aria-label={`Salida ${weekdayNames[day.weekday - 1]}`} type="time" required value={day.endTime ?? ''} onChange={event => setDays(days.map(value => value.weekday === day.weekday ? { ...value, endTime: event.target.value } : value))} /></div>)}</div>}
    </fieldset>
    <p className="create-user-field-hint">{id ? 'Guardar crea una nueva versión para el día siguiente en la zona de la instalación. No modifica versiones históricas ni retira asignaciones existentes. Sólo se admite una versión por fecha de vigencia.' : 'El nuevo horario estará habilitado y vigente desde hoy en la zona de la instalación.'}</p>
    {error || save.isError || deactivate.isError ? <p className="create-user-error" role="alert">{error ?? scheduleError(save.error ?? deactivate.error)}</p> : null}
    <div className="create-user-actions edit-user-actions">
      <button type="button" disabled={pending} onClick={onClose}>Cancelar</button>
      <button type="submit" disabled={pending}>{pending ? 'Guardando…' : id ? 'Guardar horario' : 'Crear horario'}</button>
    </div>
  </form><ConfirmationModal open={confirmDeactivate} title="Desactivar horario" message="El horario dejará de estar disponible para nuevas asignaciones y conservará sus versiones históricas." confirmLabel="Desactivar horario" busy={deactivate.isPending} onCancel={() => setConfirmDeactivate(false)} onConfirm={() => { setConfirmDeactivate(false); onBusy(true); deactivate.mutate(undefined, { onSuccess: onSaved, onError: () => setError('No fue posible desactivar el horario.'), onSettled: () => { inFlight.current = false; onBusy(false); } }); }} /></>;
}

export function ScheduleModal({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: (version: ScheduleVersion) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [employeesOpen, setEmployeesOpen] = useState(false);
  const [employeesPage, setEmployeesPage] = useState(1);
  const { detail, versions, assigned } = useScheduleDetails(id, employeesOpen, employeesPage);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} className="create-user-modal edit-user-modal schedule-modal settings-modal" aria-labelledby="schedule-title" aria-describedby="schedule-description" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <button className="settings-modal-close" type="button" aria-label="Cerrar" disabled={busy} onClick={onClose}>×</button>
    <h2 id="schedule-title">{id ? 'Editar horario' : 'Nuevo horario'}</h2>
    <p id="schedule-description" className="settings-modal-description">{id ? 'Consulta la versión vigente, sus asignaciones y cambios programados.' : 'Define los días y horarios de trabajo para tus colaboradores.'}</p>
    {id && (detail.isPending || versions.isPending) ? <p role="status">Cargando información del horario…</p> : id && (detail.isError || versions.isError || !versions.data?.items.length) ? <div role="alert"><p>No se pudo obtener el detalle y las versiones del horario.</p><button type="button" onClick={() => { void detail.refetch(); void versions.refetch(); }}>Reintentar</button></div> : <>
      {id ? <>
        <p>Se edita la versión vigente: {detail.data?.currentVersion?.version ?? '—'}, con vigencia desde {detail.data?.currentVersion?.effectiveFromDate ?? '—'}.</p>
        <details onToggle={event => { setEmployeesOpen(event.currentTarget.open); if (event.currentTarget.open) setEmployeesPage(1); }}><summary>Trabajadores asignados</summary>
          {!employeesOpen ? <p>Abre esta sección para consultar la lista actual.</p> : assigned.isPending ? <p role="status">Cargando trabajadores…</p> : assigned.isError ? <p role="alert">No se pudieron consultar los trabajadores asignados. <button type="button" onClick={() => void assigned.refetch()}>Reintentar</button></p> : assigned.data.items.length === 0 ? <p role="status">No hay trabajadores asignados a este horario.</p> : <>
            <div className="settings-table-scroll"><table className="users-table" aria-label="Trabajadores asignados"><thead><tr><th>Número</th><th>Nombre completo</th></tr></thead><tbody>{assigned.data.items.map(worker => <tr key={worker.employeeId}><td data-label="Número">{worker.employeeNumber}</td><td data-label="Nombre completo">{worker.fullName}</td></tr>)}</tbody></table></div>
            {assigned.data.total > assigned.data.pageSize ? <nav className="settings-pagination" aria-label="Paginación de trabajadores asignados"><button type="button" aria-label="Página anterior" disabled={employeesPage <= 1 || assigned.isFetching} onClick={() => setEmployeesPage(page => page - 1)}>←</button><span>Página {assigned.data.page} de {Math.ceil(assigned.data.total / assigned.data.pageSize)}</span><button type="button" aria-label="Página siguiente" disabled={employeesPage >= Math.ceil(assigned.data.total / assigned.data.pageSize) || assigned.isFetching} onClick={() => setEmployeesPage(page => page + 1)}>→</button></nav> : null}
          </>}
        </details>
        <details><summary>Versiones registradas</summary>{versions.data?.items.map(version => <div key={version.id} className="schedule-version"><p>Versión {version.version} · Desde {version.effectiveFromDate} · {version.enabled ? 'Habilitado' : 'Deshabilitado'} · {version.name}</p><ul>{version.days.map(day => <li key={day.weekday}>{weekdayNames[day.weekday - 1]}: {day.isWorkday ? `${day.startTime}–${day.endTime}` : 'No laboral'}</li>)}</ul></div>)}</details>
      </> : null}
      <ScheduleForm id={id} initial={detail.data?.currentVersion ?? versions.data?.items[0]} onSaved={onSaved} onBusy={setBusy} onClose={onClose} />
    </>}
    {id && (detail.isPending || versions.isPending || !versions.data?.items.length) ? <button type="button" onClick={onClose}>Cerrar</button> : null}
  </dialog>;
}
