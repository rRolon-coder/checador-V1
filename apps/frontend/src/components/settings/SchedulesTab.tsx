import { useRef, useState } from 'react';
import type { ScheduleVersion } from '@checador/contracts';
import { useSchedules, scheduleError } from './useSchedules';
import { ScheduleModal } from './ScheduleModal';
import { weekdayNames } from './scheduleForm';

function dayGroups(version: ScheduleVersion) {
  const groups = new Map<string, string[]>();
  version.days.filter((day): day is typeof day & { startTime: string; endTime: string } => Boolean(day.isWorkday && day.startTime && day.endTime)).forEach(day => {
    const key = `${day.startTime ?? ''}–${day.endTime ?? ''} · ${day.mealStartTime && day.mealEndTime ? `comida ${day.mealStartTime}–${day.mealEndTime}` : 'sin comida'}`;
    groups.set(key, [...(groups.get(key) ?? []), weekdayNames[day.weekday - 1] ?? '']);
  });
  return [...groups.entries()];
}

export function SchedulesTab() {
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ id: string | null } | null>(null);
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const schedules = useSchedules(page);
  const totalPages = schedules.data ? Math.ceil(schedules.data.total / schedules.data.pageSize) : 0;
  const close = () => { setEditor(null); requestAnimationFrame(() => trigger.current?.focus()); };
  return <section aria-labelledby="schedules-title">
    <div className="settings-toolbar"><h2 id="schedules-title">Horarios laborales</h2>
      <button type="button" className="settings-primary" onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: null }); }}>Nuevo horario</button>
    </div>
    {notice ? <p role="status">{notice}</p> : null}
    <div className="settings-card-grid" aria-busy={schedules.isFetching}>
      {schedules.isPending ? <p role="status">Cargando horarios…</p> : schedules.isError ? <p role="alert">{scheduleError(schedules.error)} <button type="button" onClick={() => void schedules.refetch()}>Reintentar</button></p> : schedules.data.items.length === 0 ? <p role="status">No hay horarios registrados en esta página.</p> : <div className="settings-cards-grid">{schedules.data.items.map(schedule => {
        const version = schedule.currentVersion;
        return <article className="settings-resource-card" key={schedule.id}>
          <div className="settings-resource-card-heading"><div><h3>{version?.name ?? 'Sin versión vigente'}</h3><span className={`settings-status ${version?.enabled ? 'is-enabled' : 'is-disabled'}`}>{version ? version.enabled ? 'Vigente' : 'Deshabilitado' : 'Sin versión'}</span></div><span className="settings-version">{version ? `Versión ${version.version}` : '—'}</span></div>
          {version ? <><div className="schedule-day-indicators" aria-label="Días laborales">{version.days.map(day => <span className={day.isWorkday ? 'is-workday' : ''} key={day.weekday} title={day.isWorkday ? `${weekdayNames[day.weekday - 1]} ${day.startTime}–${day.endTime}${day.mealStartTime && day.mealEndTime ? ` · comida ${day.mealStartTime}–${day.mealEndTime}` : ''}` : `${weekdayNames[day.weekday - 1]} no laboral`}>{(weekdayNames[day.weekday - 1] ?? '').slice(0, 2)}</span>)}</div><div className="schedule-card-times">{dayGroups(version).length ? dayGroups(version).map(([hours, days]) => <p key={hours}><strong>{hours}</strong><span>{days.join(', ')}</span></p>) : <p>Sin días laborales configurados</p>}</div><dl className="settings-resource-meta"><div><dt>Vigente desde</dt><dd>{version.effectiveFromDate}</dd></div></dl></> : <p className="settings-empty-hint">No hay una versión vigente para mostrar.</p>}
          <button type="button" className="settings-card-action" aria-label={`Editar horario: ${version?.name ?? 'Sin versión vigente'}`} onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: schedule.id }); }}>Editar horario</button>
        </article>;
      })}</div>}
      {(totalPages > 1 || page > 1) && !schedules.isPending ? <nav className="settings-pagination" aria-label="Paginación de horarios">
        <button type="button" aria-label="Página anterior" disabled={page <= 1 || schedules.isFetching} onClick={() => setPage(page - 1)}>←</button>
        <span>Página {page}{totalPages ? ` de ${totalPages}` : ''}</span>
        <button type="button" aria-label="Página siguiente" disabled={page >= totalPages || schedules.isFetching || schedules.isError} onClick={() => setPage(page + 1)}>→</button>
      </nav> : null}
    </div>
    {editor ? <ScheduleModal id={editor.id} onClose={close} onSaved={version => {
      setNotice(`Horario guardado: versión ${version.version}, ${version.enabled ? 'habilitado' : 'deshabilitado'}, vigente desde ${version.effectiveFromDate}. La tabla muestra la versión vigente, no la programada.`);
      close();
    }} /> : null}
  </section>;
}
