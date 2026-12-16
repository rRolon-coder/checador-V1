import { useRef, useState } from 'react';
import { useSchedules, scheduleError } from './useSchedules';
import { ScheduleModal } from './ScheduleModal';
import { weekdayNames } from './scheduleForm';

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
    <div className="settings-table-panel" aria-busy={schedules.isFetching}>
      {schedules.isPending ? <p role="status">Cargando horarios…</p> : schedules.isError ? <p role="alert">{scheduleError(schedules.error)} <button type="button" onClick={() => void schedules.refetch()}>Reintentar</button></p> : schedules.data.items.length === 0 ? <p role="status">No hay horarios registrados en esta página.</p> : <div className="settings-table-scroll"><table className="users-table" aria-label="Horarios registrados">
        <thead><tr><th>Nombre</th><th>Estado vigente</th><th>Semana laboral</th><th>Versión vigente</th><th>Vigente desde</th><th>Acciones</th></tr></thead>
        <tbody>{schedules.data.items.map(schedule => <tr key={schedule.id}>
          <td data-label="Nombre">{schedule.currentVersion?.name ?? 'Sin versión vigente'}</td>
          <td data-label="Estado vigente">{schedule.currentVersion ? schedule.currentVersion.enabled ? 'Habilitado' : 'Deshabilitado' : '—'}</td>
          <td data-label="Semana laboral">{schedule.currentVersion ? <ul className="schedule-week-summary">{schedule.currentVersion.days.map(day => <li key={day.weekday}>{weekdayNames[day.weekday - 1]}: {day.isWorkday ? `${day.startTime}–${day.endTime}` : 'No laboral'}</li>)}</ul> : '—'}</td>
          <td data-label="Versión vigente">{schedule.currentVersion?.version ?? '—'}</td><td data-label="Vigente desde">{schedule.currentVersion?.effectiveFromDate ?? '—'}</td>
          <td data-label="Acciones"><button type="button" aria-label={`Editar horario: ${schedule.currentVersion?.name ?? 'Sin versión vigente'}`} onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: schedule.id }); }}>Editar</button></td>
        </tr>)}</tbody>
      </table></div>}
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
