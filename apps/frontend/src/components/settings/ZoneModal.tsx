import { useEffect, useRef, useState } from 'react';
import type { ZoneVersion } from '@checador/contracts';
import { zoneDraft, validateZone } from './zoneForm';
import { useDeactivateZone, useSaveZone, useZoneDetails, zoneError } from './useZones';
import '../admin/CreateUserModal.css';
import '../admin/EditUserModal.css';
import { ConfirmationModal } from '../feedback/ConfirmationModal';
import { sanitizeDecimalCapture } from '../forms/inputRestrictions';

function formatUtc(value: string) { return `${new Date(value).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC`; }
function versionState(version: ZoneVersion, current: ZoneVersion | undefined) {
  if (current?.id === version.id) return 'Vigente';
  return new Date(version.effectiveFrom).getTime() > Date.now() ? 'Programada' : 'Anterior';
}

export function ZoneModal({ id, initial, onClose, onSaved }: { id: string | null; initial?: ZoneVersion | undefined; onClose: () => void; onSaved: (version: ZoneVersion) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(() => zoneDraft(initial));
  const [error, setError] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const details = useZoneDetails(id);
  const save = useSaveZone(id);
  const deactivate = useDeactivateZone(id ?? '');
  const current = details.detail.data?.currentVersion ?? details.versions.data?.items[0] ?? initial;
  const effectiveCurrent = details.detail.data?.currentVersion ?? details.versions.data?.items.filter(version => new Date(version.effectiveFrom).getTime() <= Date.now()).sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime())[0];
  const pending = busy || save.isPending || deactivate.isPending;
  useEffect(() => { if (current && id) setDraft(zoneDraft(current)); }, [current, id]);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} className={`create-user-modal edit-user-modal zone-modal settings-modal zone-create-modal${id ? ' zone-edit-modal' : ''}`} aria-labelledby="zone-title" aria-describedby="zone-description" onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <button className="settings-modal-close" type="button" aria-label="Cerrar" disabled={pending} onClick={onClose}>×</button>
    <h2 id="zone-title">{id ? 'Editar zona' : 'Nueva zona'}</h2>
    <p id="zone-description" className="settings-modal-description">{id ? 'Consulta la versión vigente y conserva el historial de la zona.' : 'Define el área donde se validará la asistencia de tus colaboradores.'}</p>
    {id && (details.detail.isPending || details.versions.isPending) ? <p role="status">Cargando datos de la zona…</p> : id && (details.detail.isError || details.versions.isError) ? <div role="alert"><p>{zoneError(details.detail.error ?? details.versions.error)}</p><button type="button" onClick={() => { void details.detail.refetch(); void details.versions.refetch(); }}>Reintentar</button></div> : <form onSubmit={event => {
      event.preventDefault(); if (pending) return;
      const parsed = validateZone(draft); if (!parsed.success) { setError('Revisa el nombre, las coordenadas y el radio. La latitud debe estar entre -90 y 90, la longitud entre -180 y 180 y el radio debe ser mayor que cero.'); return; }
      setError(null); setBusy(true);
      if (id && current?.enabled && !parsed.data.enabled) {
        setBusy(false); setConfirmDeactivate(true); return;
      }
      save.mutate(parsed.data, { onSuccess: onSaved, onError: errorValue => setError(zoneError(errorValue)), onSettled: () => setBusy(false) });
    }} aria-busy={pending}>
      <fieldset className="create-user-fields" disabled={pending}>
        <legend className="create-user-sr-only">Datos de la zona</legend>
        <label className="create-user-field">Nombre de la zona<input autoFocus required maxLength={120} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label className="create-user-field">Descripción<textarea aria-label="Descripción (opcional)" maxLength={500} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
        <div className="zone-coordinates"><label className="create-user-field">Latitud<input required inputMode="decimal" min="-90" max="90" step="any" value={draft.latitude} onChange={event => setDraft({ ...draft, latitude: sanitizeDecimalCapture(event.target.value) })} /></label><label className="create-user-field">Longitud<input required inputMode="decimal" min="-180" max="180" step="any" value={draft.longitude} onChange={event => setDraft({ ...draft, longitude: sanitizeDecimalCapture(event.target.value) })} /></label><label className="create-user-field">Radio permitido en metros<input required inputMode="decimal" min="0" step="any" value={draft.radiusMeters} onChange={event => setDraft({ ...draft, radiusMeters: sanitizeDecimalCapture(event.target.value) })} /></label></div>
        {id ? <label className="edit-user-switch"><input role="switch" type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /><span className="edit-user-switch-track" aria-hidden="true" /><span>Zona habilitada</span></label> : null}
      </fieldset>
      <p className="create-user-field-hint zone-version-note">Las coordenadas y el radio se aplican a una zona circular. Guardar una edición crea una nueva versión y conserva el historial.</p>
      {id && current ? <p className="create-user-field-hint zone-current-meta">Estado actual: {current.enabled ? 'Habilitada' : 'Deshabilitada'}. Versión {current.version}, vigente desde {formatUtc(current.effectiveFrom)}.</p> : null}
      {id ? <details className="zone-edit-history"><summary>Historial de versiones</summary>
        {!details.versions.data?.items.length ? <p className="create-user-field-hint">No hay versiones registradas.</p> : details.versions.data.items.map(version => <article key={version.id} className="zone-version">
          <h3>Versión {version.version} · {versionState(version, effectiveCurrent)}</h3>
          <dl><div><dt>Vigencia</dt><dd>{formatUtc(version.effectiveFrom)}</dd></div><div><dt>Registrada</dt><dd>{formatUtc(version.recordedAt)}</dd></div><div><dt>Estado</dt><dd>{version.enabled ? 'Habilitada' : 'Deshabilitada'}</dd></div><div><dt>Coordenadas</dt><dd>{version.latitude}, {version.longitude}</dd></div><div><dt>Radio permitido</dt><dd>{version.radiusMeters} metros</dd></div>{version.description ? <div><dt>Descripción</dt><dd>{version.description}</dd></div> : null}</dl>
        </article>)}
      </details> : null}
      {error || save.isError || deactivate.isError ? <p className="create-user-error" role="alert">{error ?? zoneError(save.error ?? deactivate.error)}</p> : null}
      <div className="create-user-actions edit-user-actions"><button type="button" disabled={pending} onClick={onClose}>Cancelar</button><button type="submit" disabled={pending}>{pending ? 'Guardando…' : id ? 'Guardar cambios' : 'Agregar zona'}</button></div>
    </form>}
    <ConfirmationModal open={confirmDeactivate} title="Desactivar zona" message="La zona dejará de estar disponible para nuevas validaciones y se conservará su historial." confirmLabel="Desactivar zona" busy={deactivate.isPending} onCancel={() => setConfirmDeactivate(false)} onConfirm={() => { setConfirmDeactivate(false); setBusy(true); deactivate.mutate(undefined, { onSuccess: onSaved, onError: errorValue => setError(zoneError(errorValue)), onSettled: () => setBusy(false) }); }} />
  </dialog>;
}
