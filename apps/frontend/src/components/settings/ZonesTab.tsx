import { useRef, useState, type CSSProperties } from 'react';
import type { ZoneVersion } from '@checador/contracts';
import { ZoneModal } from './ZoneModal';
import { useZones, zoneError } from './useZones';

export function ZonesTab() {
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ id: string | null; initial?: ZoneVersion | undefined } | null>(null);
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const zones = useZones(page);
  const totalPages = zones.data ? Math.ceil(zones.data.total / zones.data.pageSize) : 0;
  const close = () => { setEditor(null); requestAnimationFrame(() => trigger.current?.focus()); };
  return <section aria-labelledby="settings-zones-title">
    <div className="settings-toolbar"><h2 id="settings-zones-title">Zonas autorizadas</h2><button type="button" className="settings-primary" onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: null }); }}>Nueva zona</button></div>
    {notice ? <p role="status">{notice}</p> : null}
    <div className="settings-card-grid" aria-busy={zones.isFetching}>
      {zones.isPending ? <p role="status">Cargando zonas…</p> : zones.isError ? <p role="alert">{zoneError(zones.error)} <button type="button" onClick={() => void zones.refetch()}>Reintentar</button></p> : zones.data.items.length === 0 ? <p role="status">No hay zonas registradas en esta página.</p> : <div className="settings-cards-grid">{zones.data.items.map(zone => { const version = zone.currentVersion; return <article className="settings-resource-card zone-resource-card" key={zone.id}>
        <div className="settings-resource-card-heading"><div><h3><span className="zone-location-icon" aria-hidden="true">⌖</span>{version?.name ?? 'Sin versión vigente'}</h3><span className={`settings-status ${version?.enabled ? 'is-enabled' : 'is-disabled'}`}>{version ? version.enabled ? 'Vigente' : 'Deshabilitada' : 'Sin versión'}</span></div><span className="settings-version">{version ? `Versión ${version.version}` : '—'}</span></div>
        {version ? <><div className="zone-radius-visual" aria-label={`Representación esquemática del radio de ${version.radiusMeters} metros`}><span style={{ '--zone-radius-size': `${Math.max(32, Math.min(82, Number(version.radiusMeters) / 4))}px` } as CSSProperties}><i /></span><small>Radio autorizado: <strong>{version.radiusMeters} m</strong></small></div><dl className="settings-resource-meta"><div><dt>Coordenadas</dt><dd>{version.latitude}, {version.longitude}</dd></div><div><dt>Vigente desde</dt><dd>{new Date(version.effectiveFrom).toLocaleDateString('es-MX', { timeZone: 'UTC' })}</dd></div></dl></> : <p className="settings-empty-hint">No hay una versión vigente para mostrar.</p>}
        <button type="button" className="settings-card-action" aria-label={`Editar zona: ${version?.name ?? 'Sin versión vigente'}`} onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: zone.id, initial: version ?? undefined }); }}>Editar zona</button>
      </article>; })}</div>}
      {(totalPages > 1 || page > 1) && !zones.isPending ? <nav className="settings-pagination" aria-label="Paginación de zonas"><button type="button" aria-label="Página anterior" disabled={page <= 1 || zones.isFetching} onClick={() => setPage(page - 1)}>←</button><span>Página {page}{totalPages ? ` de ${totalPages}` : ''}</span><button type="button" aria-label="Página siguiente" disabled={page >= totalPages || zones.isFetching || zones.isError} onClick={() => setPage(page + 1)}>→</button></nav> : null}
    </div>
    {editor ? <ZoneModal id={editor.id} initial={editor.initial} onClose={close} onSaved={version => { setNotice(`Zona guardada: versión ${version.version}, ${version.enabled ? 'habilitada' : 'deshabilitada'}, vigente desde ${new Date(version.effectiveFrom).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC.`); close(); }} /> : null}
  </section>;
}
