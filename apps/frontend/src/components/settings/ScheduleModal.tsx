import { useEffect, useRef, useState } from 'react';
import type { ScheduleVersion } from '@checador/contracts';
import { scheduleDraft, validateSchedule, weekdayNames } from './scheduleForm';
import { useSaveSchedule, useScheduleDetails, scheduleError } from './useSchedules';
import '../admin/CreateUserModal.css';
import '../admin/EditUserModal.css';

function ScheduleForm({ id, initial, onSaved, onBusy, onClose }: {
  id: string | null; initial?: ScheduleVersion | undefined;
  onSaved: (version: ScheduleVersion) => void; onBusy: (busy: boolean) => void; onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [days, setDays] = useState(() => scheduleDraft(initial));
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const save = useSaveSchedule(id);
  return <form onSubmit={event => {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = validateSchedule(name, enabled, days);
    if (!parsed.success) {
      setError('Revisa el nombre (1 a 120 caracteres) y las horas: cada día laboral requiere entrada y salida, con salida posterior a la entrada.'); return;
    }
    setError(null); inFlight.current = true; onBusy(true);
    save.mutate(parsed.data, {
      onSuccess: onSaved,
      onSettled: () => { inFlight.current = false; onBusy(false); },
    });
  }} aria-busy={save.isPending}>
    <fieldset className="create-user-fields" disabled={save.isPending}>
      <legend className="create-user-sr-only">Datos del horario</legend>
      <label className="create-user-field">Nombre del horario<input autoFocus value={name} required maxLength={120} onChange={event => setName(event.target.value)} /></label>
      {id ? <label className="edit-user-switch"><input role="switch" type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /><span className="edit-user-switch-track" aria-hidden="true" /><span>Horario habilitado</span></label> : null}
      <p className="create-user-field-hint">Marca los días laborales e indica sus horas. Los días no laborales se envían sin horas. No se admiten intervalos que crucen medianoche.</p>
      <div className="schedule-week">
        {days.map((day, index) => <div className="schedule-day" key={day.weekday}>
          <label><input type="checkbox" checked={day.isWorkday} onChange={event => setDays(days.map((value, i) => i === index ? { ...value, isWorkday: event.target.checked } : value))} />{weekdayNames[index]}</label>
          <label>Entrada<input aria-label={`Entrada ${weekdayNames[index]}`} type="time" required={day.isWorkday} disabled={!day.isWorkday} value={day.startTime} onChange={event => setDays(days.map((value, i) => i === index ? { ...value, startTime: event.target.value } : value))} /></label>
          <label>Salida<input aria-label={`Salida ${weekdayNames[index]}`} type="time" required={day.isWorkday} disabled={!day.isWorkday} value={day.endTime} onChange={event => setDays(days.map((value, i) => i === index ? { ...value, endTime: event.target.value } : value))} /></label>
        </div>)}
      </div>
    </fieldset>
    <p className="create-user-field-hint">{id ? 'Guardar crea una nueva versión para el día siguiente en la zona de la instalación. No modifica versiones históricas ni retira asignaciones existentes. Sólo se admite una versión por fecha de vigencia.' : 'El nuevo horario estará habilitado y vigente desde hoy en la zona de la instalación.'}</p>
    {error || save.isError ? <p className="create-user-error" role="alert">{error ?? scheduleError(save.error)}</p> : null}
    <div className="create-user-actions edit-user-actions">
      <button type="button" disabled={save.isPending} onClick={onClose}>Cancelar</button>
      <button type="submit" disabled={save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar horario'}</button>
    </div>
  </form>;
}

export function ScheduleModal({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: (version: ScheduleVersion) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const { versions, assigned } = useScheduleDetails(id);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} className="create-user-modal edit-user-modal schedule-modal" aria-labelledby="schedule-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="schedule-title">{id ? 'Editar horario' : 'Nuevo horario'}</h2>
    {id && versions.isPending ? <p role="status">Cargando versiones…</p> : id && (!versions.data?.items.length) ? <div role="alert"><p>No se pudieron obtener las versiones del horario.</p><button type="button" onClick={() => void versions.refetch()}>Reintentar</button></div> : <>
      {id ? <>
        <p>Se edita la última versión registrada: {versions.data?.items[0]?.version}, con vigencia desde {versions.data?.items[0]?.effectiveFromDate}.</p>
        {assigned.isSuccess ? <p>Trabajadores con asignación vigente: {assigned.data}.</p> : assigned.isError ? <p role="alert">No se pudieron consultar las asignaciones. <button type="button" onClick={() => void assigned.refetch()}>Reintentar</button></p> : <p role="status">Consultando asignaciones…</p>}
        <details><summary>Versiones registradas</summary>{versions.data?.items.map(version => <div key={version.id} className="schedule-version"><p>Versión {version.version} · Desde {version.effectiveFromDate} · {version.enabled ? 'Habilitado' : 'Deshabilitado'} · {version.name}</p><ul>{version.days.map(day => <li key={day.weekday}>{weekdayNames[day.weekday - 1]}: {day.isWorkday ? `${day.startTime}–${day.endTime}` : 'No laboral'}</li>)}</ul></div>)}</details>
      </> : null}
      <ScheduleForm id={id} initial={versions.data?.items[0]} onSaved={onSaved} onBusy={setBusy} onClose={onClose} />
    </>}
    {id && (versions.isPending || !versions.data?.items.length) ? <button type="button" onClick={onClose}>Cerrar</button> : null}
  </dialog>;
}
