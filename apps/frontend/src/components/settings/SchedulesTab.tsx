import { useRef, useState } from 'react';
import type { ScheduleVersion } from '@checador/contracts';
import editIcon from '../../assets/icons/Accions/boxicons_edit-alt-filled.svg';
import addIcon from '../../assets/icons/add-user.svg';
import { useSchedules, scheduleError } from './useSchedules';
import { ScheduleModal } from './ScheduleModal';
import { weekdayNames } from './scheduleForm';

function dayTime(version: ScheduleVersion, weekday: number) {
  const day = version.days.find(item => item.weekday === weekday);
  if (!day || !day.isWorkday) return 'Descanso';
  if (!day.startTime || !day.endTime) return 'Sin horario';
  const meal = day.mealStartTime && day.mealEndTime ? ` · comida ${day.mealStartTime}–${day.mealEndTime}` : '';
  return `${day.startTime}–${day.endTime}${meal}`;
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
    <div className="settings-toolbar schedules-toolbar">
      <h2 id="schedules-title">Horarios laborales disponibles</h2>
      <button type="button" className="settings-primary schedules-add-button" onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: null }); }}>
        <img src={addIcon} alt="" aria-hidden="true" />
        Agregar nuevo horario
      </button>
    </div>
    {notice ? <p role="status">{notice}</p> : null}
    <div className="settings-card-grid schedules-card-grid" aria-busy={schedules.isFetching}>
      {schedules.isPending ? <p role="status">Cargando horarios…</p> : schedules.isError ? <p role="alert">{scheduleError(schedules.error)} <button type="button" onClick={() => void schedules.refetch()}>Reintentar</button></p> : schedules.data.items.length === 0 ? <p role="status">No hay horarios registrados en esta página.</p> : <div className="settings-cards-grid schedules-cards-grid">{schedules.data.items.map(schedule => {
        const version = schedule.currentVersion;
        return <article className="settings-resource-card schedule-resource-card" key={schedule.id}>
          <div className="settings-resource-card-heading">
            <h3>{version?.name ?? 'Sin versión vigente'}</h3>
            <button type="button" className="schedule-edit-button" aria-label={`Editar horario: ${version?.name ?? 'Sin versión vigente'}`} onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: schedule.id }); }}>
              <img src={editIcon} alt="" aria-hidden="true" />
            </button>
          </div>
          {version ? <>
            <div className="schedule-days-list" aria-label={`Días y horarios de ${version.name}`}>
              {weekdayNames.map((name, index) => {
                const isWorkday = Boolean(version.days.find(day => day.weekday === index + 1)?.isWorkday);
                return <div className={`schedule-day-row${isWorkday ? ' is-workday' : ' is-rest-day'}`} key={name}>
                  <span>{name}</span>
                  <span>{dayTime(version, index + 1)}</span>
                </div>;
              })}
            </div>
            <dl className="settings-resource-meta schedule-resource-meta">
              <div><dt>Vigente desde</dt><dd>{version.effectiveFromDate}</dd></div>
              <div><dt>Versión</dt><dd>{version.version}</dd></div>
            </dl>
          </> : <p className="settings-empty-hint">No hay una versión vigente para mostrar.</p>}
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
