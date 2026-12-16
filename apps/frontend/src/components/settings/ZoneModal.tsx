import { useEffect, useRef, useState } from 'react';
import type { ZoneVersion } from '@checador/contracts';
import { zoneDraft, validateZone } from './zoneForm';
import { useSaveZone, useZoneDetails, zoneError } from './useZones';
import '../admin/CreateUserModal.css';
import '../admin/EditUserModal.css';

function formatUtc(value: string) { return `${new Date(value).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC`; }

export function ZoneModal({ id, initial, onClose, onSaved }: { id: string | null; initial?: ZoneVersion | undefined; onClose: () => void; onSaved: (version: ZoneVersion) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(() => zoneDraft(initial));
  const [error, setError] = useState<string | null>(null);
  const details = useZoneDetails(id);
  const save = useSaveZone(id);
  const current = details.data?.items[0] ?? initial;
  useEffect(() => { if (current && id) setDraft(zoneDraft(current)); }, [current, id]);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} className="create-user-modal edit-user-modal zone-modal" aria-labelledby="zone-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="zone-title">{id ? 'Editar zona' : 'Nueva zona'}</h2>
    {id && details.isPending ? <p role="status">Cargando versiones…</p> : id && details.isError ? <div role="alert"><p>{zoneError(details.error)}</p><button type="button" onClick={() => void details.refetch()}>Reintentar</button></div> : <form onSubmit={event => {
      event.preventDefault(); if (busy) return;
      const parsed = validateZone(draft); if (!parsed.success) { setError('Revisa el nombre, las coordenadas y el radio. La latitud debe estar entre -90 y 90, la longitud entre -180 y 180 y el radio debe ser mayor que cero.'); return; }
      setError(null); setBusy(true); save.mutate(parsed.data, { onSuccess: onSaved, onSettled: () => setBusy(false) });
    }} aria-busy={save.isPending}>
      <fieldset className="create-user-fields" disabled={busy}>
        <legend className="create-user-sr-only">Datos de la zona</legend>
        <label className="create-user-field">Nombre de la zona<input autoFocus required maxLength={120} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label className="create-user-field">Descripción (opcional)<textarea maxLength={500} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
        <div className="zone-coordinates"><label className="create-user-field">Latitud<input required inputMode="decimal" value={draft.latitude} onChange={event => setDraft({ ...draft, latitude: event.target.value })} /></label><label className="create-user-field">Longitud<input required inputMode="decimal" value={draft.longitude} onChange={event => setDraft({ ...draft, longitude: event.target.value })} /></label></div>
        <label className="create-user-field">Radio permitido (metros)<input required inputMode="decimal" value={draft.radiusMeters} onChange={event => setDraft({ ...draft, radiusMeters: event.target.value })} /></label>
        {id ? <label className="edit-user-switch"><input role="switch" type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /><span className="edit-user-switch-track" aria-hidden="true" /><span>Zona habilitada</span></label> : null}
      </fieldset>
      <p className="create-user-field-hint">Las coordenadas y el radio se aplican a una zona circular. Guardar una edición crea una nueva versión y conserva el historial.</p>
      {id && current ? <p className="create-user-field-hint">Versión {current.version}, vigente desde {formatUtc(current.effectiveFrom)}.</p> : null}
      {error || save.isError ? <p className="create-user-error" role="alert">{error ?? zoneError(save.error)}</p> : null}
      <div className="create-user-actions edit-user-actions"><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar zona'}</button></div>
    </form>}
  </dialog>;
}
