import { useEffect, useRef, useState } from 'react';
import { weeklySummarySchema, type ScheduleVersion } from '@checador/contracts';
import { scheduleDraft, validateSchedule, weekdayNames } from './scheduleForm';
import { useSaveSchedule, usePreviewSchedule, useDeactivateSchedule, useScheduleDetails, scheduleError } from './useSchedules';
import '../admin/CreateUserModal.css';
import '../admin/EditUserModal.css';
import { ConfirmationModal } from '../feedback/ConfirmationModal';
import usersIcon from '../../assets/icons/user-menu.svg';

function hasUniformHours(days: ReturnType<typeof scheduleDraft>) {
  const workdays = days.filter(day => day.isWorkday);
  return workdays.length > 0 && workdays.every(day => day.startTime === workdays[0]?.startTime && day.endTime === workdays[0]?.endTime
    && day.mealStartTime === workdays[0]?.mealStartTime && day.mealEndTime === workdays[0]?.mealEndTime);
}

type WeeklySummary = ReturnType<typeof weeklySummarySchema.parse>;

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `${hours} h ${String(remaining).padStart(2, '0')} min`;
}

function WeeklySummary({ summary, days }: { summary: WeeklySummary; days: ReturnType<typeof scheduleDraft> }) {
  const rest = new Set(summary.restWeekdays);
  const workdayNames = days.filter(day => !rest.has(day.weekday)).map(day => weekdayNames[day.weekday - 1]);
  const restdayNames = summary.restWeekdays.map(day => weekdayNames[day - 1]);
  return <section className="schedule-weekly-summary" aria-labelledby="schedule-weekly-summary-title">
    <h3 id="schedule-weekly-summary-title">Resumen semanal</h3>
    <p><strong>Días laborables:</strong> {workdayNames.join(', ') || 'Ninguno'}</p>
    <p><strong>Días de descanso:</strong> {restdayNames.join(', ') || 'Ninguno'}</p>
    <dl>
      <div><dt>Horas brutas</dt><dd>{duration(summary.weeklyGrossMinutes)}</dd></div>
      <div><dt>Tiempo de comida</dt><dd>{duration(summary.weeklyMealMinutes)}</dd></div>
      <div><dt>Horas ordinarias</dt><dd>{duration(summary.weeklyOrdinaryMinutes)}</dd></div>
      <div><dt>Límite semanal vigente</dt><dd>{duration(summary.weeklyLimitMinutes)}</dd></div>
    </dl>
    <p className={summary.exceedsWeeklyLimit ? 'schedule-weekly-warning' : 'schedule-weekly-ok'} role={summary.exceedsWeeklyLimit ? 'alert' : 'status'}>
      {summary.exceedsWeeklyLimit ? 'El horario excede el límite semanal vigente.' : 'El horario está dentro del límite semanal vigente.'}
    </p>
  </section>;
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
  const [uniformMealStart, setUniformMealStart] = useState(() => scheduleDraft(initial).find(day => day.isWorkday)?.mealStartTime ?? '');
  const [uniformMealEnd, setUniformMealEnd] = useState(() => scheduleDraft(initial).find(day => day.isWorkday)?.mealEndTime ?? '');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const inFlight = useRef(false);
  const save = useSaveSchedule(id);
  const preview = usePreviewSchedule(id);
  const deactivate = useDeactivateSchedule(id ?? '');
  const pending = save.isPending || preview.isPending || deactivate.isPending;
  const daysForSubmit = () => sameHours
    ? days.map(day => day.isWorkday ? { ...day, startTime: uniformStart, endTime: uniformEnd, mealStartTime: uniformMealStart, mealEndTime: uniformMealEnd } : day)
    : days;
  const requestPreview = () => {
    const parsed = validateSchedule(name, enabled, daysForSubmit());
    if (!parsed.success) {
      setError('Revisa el nombre y las horas: ambas horas de comida deben estar completas y dentro de la jornada laboral.');
      return;
    }
    setError(null); onBusy(true);
    preview.mutate({ name: parsed.data.name, days: parsed.data.days }, {
      onSuccess: setSummary,
      onError: errorValue => setError(scheduleError(errorValue)),
      onSettled: () => onBusy(false),
    });
  };
  return <><form onSubmit={event => {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = validateSchedule(name, enabled, daysForSubmit());
    if (!parsed.success) {
      setError('Revisa el nombre y las horas: ambas horas de comida deben estar completas y dentro de la jornada laboral.'); return;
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
      <p className="create-user-field-hint">Marca los días laborales e indica sus horas. Los días no laborales se envían sin horas. La comida, si se configura, debe quedar dentro de la jornada.</p>
      <div className="schedule-week-grid" role="group" aria-label="Días y horarios laborales">
        <div className="schedule-week-heading" aria-hidden="true"><span>Días laborales</span><span>Hora de entrada</span><span>Hora de salida</span><span>Horario de comida</span></div>
        {days.map(day => {
          const weekdayName = weekdayNames[day.weekday - 1] ?? `Día ${day.weekday}`;
          const updateDay = (field: 'startTime' | 'endTime' | 'mealStartTime' | 'mealEndTime', value: string) => setDays(current => current.map(item => item.weekday === day.weekday ? { ...item, [field]: value } : item));
          return <div className={`schedule-week-row${day.isWorkday ? '' : ' is-rest-day'}`} key={day.weekday}>
            <button type="button" className={day.isWorkday ? 'is-selected' : ''} aria-pressed={day.isWorkday} aria-label={`${weekdayName}: ${day.isWorkday ? 'día laboral' : 'día de descanso'}`} onClick={() => setDays(current => current.map(item => item.weekday === day.weekday ? { ...item, isWorkday: !item.isWorkday } : item))}>{weekdayName}</button>
            <input aria-label={`Entrada ${weekdayName}`} type="time" required={day.isWorkday} disabled={!day.isWorkday} value={sameHours ? uniformStart : day.startTime ?? ''} onChange={event => sameHours ? setUniformStart(event.target.value) : updateDay('startTime', event.target.value)} />
            <input aria-label={`Salida ${weekdayName}`} type="time" required={day.isWorkday} disabled={!day.isWorkday} value={sameHours ? uniformEnd : day.endTime ?? ''} onChange={event => sameHours ? setUniformEnd(event.target.value) : updateDay('endTime', event.target.value)} />
            <div className="schedule-row-meal"><input aria-label={`Inicio de comida ${weekdayName}`} type="time" disabled={!day.isWorkday} value={sameHours ? uniformMealStart : day.mealStartTime ?? ''} onChange={event => sameHours ? setUniformMealStart(event.target.value) : updateDay('mealStartTime', event.target.value)} /><span aria-hidden="true">–</span><input aria-label={`Fin de comida ${weekdayName}`} type="time" disabled={!day.isWorkday} value={sameHours ? uniformMealEnd : day.mealEndTime ?? ''} onChange={event => sameHours ? setUniformMealEnd(event.target.value) : updateDay('mealEndTime', event.target.value)} /></div>
          </div>;
        })}
      </div>
      <label className="settings-check-option"><input type="checkbox" checked={sameHours} onChange={event => { const enabledSame = event.target.checked; if (enabledSame) { const source = days.find(day => day.isWorkday); setUniformStart(source?.startTime ?? ''); setUniformEnd(source?.endTime ?? ''); setUniformMealStart(source?.mealStartTime ?? ''); setUniformMealEnd(source?.mealEndTime ?? ''); } else { setDays(current => current.map(day => day.isWorkday ? { ...day, startTime: uniformStart, endTime: uniformEnd, mealStartTime: uniformMealStart, mealEndTime: uniformMealEnd } : day)); } setSameHours(enabledSame); }} /><span>Aplicar las mismas horas a todos los días seleccionados</span></label>
    </fieldset>
    {summary ? <WeeklySummary summary={summary} days={daysForSubmit()} /> : null}
    <p className="create-user-field-hint">{id ? 'Guardar crea una nueva versión para el día siguiente en la zona de la instalación. No modifica versiones históricas ni retira asignaciones existentes. Sólo se admite una versión por fecha de vigencia.' : 'El nuevo horario estará habilitado y vigente desde hoy en la zona de la instalación.'}</p>
    {error || save.isError || preview.isError || deactivate.isError ? <p className="create-user-error" role="alert">{error ?? scheduleError(preview.error ?? save.error ?? deactivate.error)}</p> : null}
    <button className="schedule-preview-action" type="button" disabled={pending} onClick={requestPreview}>{preview.isPending ? 'Calculando…' : 'Previsualizar semana'}</button>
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
  return <dialog ref={dialog} className={`create-user-modal edit-user-modal schedule-modal settings-modal schedule-create-modal${id ? ' schedule-edit-modal' : ''}`} aria-labelledby="schedule-title" aria-describedby="schedule-description" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <button className="settings-modal-close" type="button" aria-label="Cerrar" disabled={busy} onClick={onClose}>×</button>
    <h2 id="schedule-title">{id ? (detail.data?.currentVersion?.name ?? 'Editar horario') : 'Nuevo horario'}</h2>
    <p id="schedule-description" className="settings-modal-description">{id ? 'Consulta la versión vigente, sus asignaciones y cambios programados.' : 'Define los días y horarios de trabajo para tus colaboradores.'}</p>
    {id && (detail.isPending || versions.isPending) ? <p role="status">Cargando información del horario…</p> : id && (detail.isError || versions.isError || !versions.data?.items.length) ? <div role="alert"><p>No se pudo obtener el detalle y las versiones del horario.</p><button type="button" onClick={() => { void detail.refetch(); void versions.refetch(); }}>Reintentar</button></div> : <>
      {id ? <>
        <p className="schedule-edit-meta">Se edita la versión vigente: {detail.data?.currentVersion?.version ?? '—'}, con vigencia desde {detail.data?.currentVersion?.effectiveFromDate ?? '—'}.</p>
        <details onToggle={event => { setEmployeesOpen(event.currentTarget.open); if (event.currentTarget.open) setEmployeesPage(1); }}><summary><img src={usersIcon} alt="" aria-hidden="true" /> <span>{assigned.data ? `${assigned.data.total} trabajador${assigned.data.total === 1 ? '' : 'es'}` : 'Trabajadores asignados'}</span><span className="schedule-secondary-action">Ver trabajadores</span></summary>
          {!employeesOpen ? <p>Abre esta sección para consultar la lista actual.</p> : assigned.isPending ? <p role="status">Cargando trabajadores…</p> : assigned.isError ? <p role="alert">No se pudieron consultar los trabajadores asignados. <button type="button" onClick={() => void assigned.refetch()}>Reintentar</button></p> : assigned.data.items.length === 0 ? <p role="status">No hay trabajadores asignados a este horario.</p> : <>
            <div className="settings-table-scroll"><table className="users-table" aria-label="Trabajadores asignados"><thead><tr><th>Número</th><th>Nombre completo</th></tr></thead><tbody>{assigned.data.items.map(worker => <tr key={worker.employeeId}><td data-label="Número">{worker.employeeNumber}</td><td data-label="Nombre completo">{worker.fullName}</td></tr>)}</tbody></table></div>
            {assigned.data.total > assigned.data.pageSize ? <nav className="settings-pagination" aria-label="Paginación de trabajadores asignados"><button type="button" aria-label="Página anterior" disabled={employeesPage <= 1 || assigned.isFetching} onClick={() => setEmployeesPage(page => page - 1)}>←</button><span>Página {assigned.data.page} de {Math.ceil(assigned.data.total / assigned.data.pageSize)}</span><button type="button" aria-label="Página siguiente" disabled={employeesPage >= Math.ceil(assigned.data.total / assigned.data.pageSize) || assigned.isFetching} onClick={() => setEmployeesPage(page => page + 1)}>→</button></nav> : null}
          </>}
        </details>
        <details><summary><span className="schedule-secondary-action">Ver versiones registradas ({versions.data?.items.length ?? 0})</span></summary>{versions.data?.items.map(version => <div key={version.id} className="schedule-version"><p>Versión {version.version} · Desde {version.effectiveFromDate} · {version.enabled ? 'Habilitado' : 'Deshabilitado'} · {version.name}</p><ul>{version.days.map(day => <li key={day.weekday}>{weekdayNames[day.weekday - 1]}: {day.isWorkday ? `${day.startTime}–${day.endTime}${day.mealStartTime && day.mealEndTime ? ` · comida ${day.mealStartTime}–${day.mealEndTime}` : ''}` : 'No laboral'}</li>)}</ul></div>)}</details>
      </> : null}
      <ScheduleForm id={id} initial={detail.data?.currentVersion ?? versions.data?.items[0]} onSaved={onSaved} onBusy={setBusy} onClose={onClose} />
    </>}
    {id && (detail.isPending || versions.isPending || !versions.data?.items.length) ? <button type="button" onClick={onClose}>Cerrar</button> : null}
  </dialog>;
}
