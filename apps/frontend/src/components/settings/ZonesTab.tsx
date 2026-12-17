import { useRef, useState } from 'react';
import type { ZoneVersion } from '@checador/contracts';
import { ZoneModal } from './ZoneModal';
import { useZones, zoneError } from './useZones';
import editIcon from '../../assets/icons/Accions/boxicons_edit-alt-filled.svg';

function versionLabel(version: number) {
  const suffix = version === 1 || version === 3 ? 'ra' : version === 2 ? 'da' : 'ta';
  return `${version}${suffix} versión`;
}

export function ZonesTab() {
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ id: string | null; initial?: ZoneVersion | undefined } | null>(null);
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const zones = useZones(page);
  const totalPages = zones.data ? Math.ceil(zones.data.total / zones.data.pageSize) : 0;
  const close = () => { setEditor(null); requestAnimationFrame(() => trigger.current?.focus()); };
  return <section aria-labelledby="settings-zones-title">
    <div className="settings-toolbar"><h2 id="settings-zones-title">Zonas activas</h2><button type="button" className="settings-primary" onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: null }); }}>+ Agregar nueva zona</button></div>
    {notice ? <p role="status">{notice}</p> : null}
    <div className="settings-card-grid" aria-busy={zones.isFetching}>
      {zones.isPending ? <p role="status">Cargando zonas…</p> : zones.isError ? <p role="alert">{zoneError(zones.error)} <button type="button" onClick={() => void zones.refetch()}>Reintentar</button></p> : zones.data.items.length === 0 ? <p role="status">No hay zonas registradas en esta página.</p> : <div className="settings-zones-table-wrap"><table className="settings-zones-table"><thead><tr><th>Nombre</th><th>Latitud</th><th>Longitud</th><th>Radio permitido</th><th>Estado</th><th>Versión</th><th><span className="settings-sr-only">Acciones</span></th></tr></thead><tbody>{zones.data.items.map(zone => { const version = zone.currentVersion; return <tr key={zone.id}><td data-label="Nombre">{version?.name ?? 'Sin versión vigente'}</td><td data-label="Latitud">{version?.latitude ?? '—'}</td><td data-label="Longitud">{version?.longitude ?? '—'}</td><td data-label="Radio permitido">{version ? `${version.radiusMeters} m` : '—'}</td><td data-label="Estado">{version ? version.enabled ? 'Habilitada' : 'Deshabilitada' : 'Sin versión'}</td><td data-label="Versión">{version ? versionLabel(version.version) : '—'}</td><td data-label="Acciones"><button type="button" className="settings-zone-edit" aria-label={`Editar zona: ${version?.name ?? 'Sin versión vigente'}`} onClick={event => { trigger.current = event.currentTarget; setNotice(''); setEditor({ id: zone.id, initial: version ?? undefined }); }}><img src={editIcon} alt="" /></button></td></tr>; })}</tbody></table></div>}
      {(totalPages > 1 || page > 1) && !zones.isPending ? <nav className="settings-pagination" aria-label="Paginación de zonas"><button type="button" aria-label="Página anterior" disabled={page <= 1 || zones.isFetching} onClick={() => setPage(page - 1)}>←</button><span>Página {page}{totalPages ? ` de ${totalPages}` : ''}</span><button type="button" aria-label="Página siguiente" disabled={page >= totalPages || zones.isFetching || zones.isError} onClick={() => setPage(page + 1)}>→</button></nav> : null}
    </div>
    {editor ? <ZoneModal id={editor.id} initial={editor.initial} onClose={close} onSaved={version => { setNotice(`Zona guardada: versión ${version.version}, ${version.enabled ? 'habilitada' : 'deshabilitada'}, vigente desde ${new Date(version.effectiveFrom).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC.`); close(); }} /> : null}
  </section>;
}
