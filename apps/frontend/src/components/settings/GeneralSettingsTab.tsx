import { useEffect, useRef, useState } from 'react';
import type { WorkforceSettingsInput, WhatsappSettingsInput } from '@checador/contracts';
import { settingsError, useInitializeSettings, useSaveWhatsappSettings, useSaveWorkforceSettings, useSettings, useSettingsHistory } from './useSettings';

function numberValue(value: number | undefined) { return value === undefined ? '' : String(value); }
function parseNumber(value: string) { return /^\d+$/.test(value) ? Number(value) : NaN; }
function validWorkforce(values: Record<keyof WorkforceSettingsInput, string>) {
  const input = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, parseNumber(value)])) as WorkforceSettingsInput;
  return Number.isInteger(input.entryLateMinutes) && input.entryLateMinutes >= 0 && input.entryLateMinutes <= 1440 && Number.isInteger(input.exitEarlyMinutes) && input.exitEarlyMinutes >= 0 && input.exitEarlyMinutes <= 1440 && Number.isInteger(input.cutoffGraceMinutes) && input.cutoffGraceMinutes >= 0 && input.cutoffGraceMinutes <= 1440 ? input : null;
}
function validWhatsapp(values: Record<keyof WhatsappSettingsInput, string>) {
  const input = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, parseNumber(value)])) as WhatsappSettingsInput;
  return Number.isInteger(input.conversationTtlSeconds) && input.conversationTtlSeconds >= 60 && input.conversationTtlSeconds <= 2592000 && Number.isInteger(input.receiveToleranceSeconds) && input.receiveToleranceSeconds >= 60 && input.receiveToleranceSeconds <= 2592000 ? input : null;
}
function Field({ label, value, min, max, unit, onChange }: { label: string; value: string; min: number; max: number; unit: string; onChange: (value: string) => void }) {
  return <label className="create-user-field">{label}<span className="settings-number-field"><input type="number" min={min} max={max} step={1} inputMode="numeric" value={value} onChange={event => onChange(event.target.value)} /><small>{unit}</small></span></label>;
}

function historyStatus(id: string, currentId: string | undefined, programmedIds: Set<string>) {
  if (id === currentId) return 'Vigente';
  return programmedIds.has(id) ? 'Programada' : 'Anterior';
}
function formatInstant(value: string) { return new Date(value).toLocaleString('es-MX', { timeZone: 'UTC' }) + ' UTC'; }
function formatDateOnly(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}
function formatInstantDate(value: string) { return formatDateOnly(new Date(value).toISOString()); }

function SettingsHistoryDialog({ open, onClose, workforceId, whatsappId, programmedWorkforce, programmedWhatsapp }: {
  open: boolean;
  onClose: () => void;
  workforceId: string;
  whatsappId: string;
  programmedWorkforce: string[];
  programmedWhatsapp: string[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const history = useSettingsHistory(open);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  if (!open) return null;
  const workforceProgrammed = new Set(programmedWorkforce);
  const whatsappProgrammed = new Set(programmedWhatsapp);
  return <dialog ref={dialog} className="create-user-modal settings-modal settings-history-modal" aria-labelledby="settings-history-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <button className="settings-modal-close" type="button" aria-label="Cerrar historial" onClick={onClose}>×</button>
    <h2 id="settings-history-title">Historial de configuración</h2>
    <p className="settings-modal-description">Consulta las versiones registradas y su vigencia. Este historial es de sólo lectura.</p>
    {history.isPending ? <p role="status">Cargando historial…</p> : history.isError ? <p role="alert">{settingsError(history.error)} <button type="button" onClick={() => void history.refetch()}>Reintentar</button></p> : history.data && history.data.workforce.length === 0 && history.data.whatsapp.length === 0 ? <p role="status">No hay versiones de configuración registradas.</p> : null}
    {history.data ? <div className="settings-history-groups"><section><h4>Asistencia y tolerancias</h4>{history.data.workforce.length === 0 ? <p className="create-user-field-hint">Sin versiones registradas.</p> : history.data.workforce.map(item => <details className="settings-history-item" key={`workforce-${item.id}`}><summary>Versión {item.version} · {historyStatus(item.id, workforceId, workforceProgrammed)}</summary><dl><div><dt>Vigencia</dt><dd>{formatDateOnly(item.effectiveFromDate)}</dd></div><div><dt>Registrada</dt><dd>{formatInstant(item.recordedAt)}</dd></div><div><dt>Tolerancia de entrada</dt><dd>{item.entryLateMinutes} minutos</dd></div><div><dt>Tolerancia de salida</dt><dd>{item.exitEarlyMinutes} minutos</dd></div><div><dt>Gracia de cierre</dt><dd>{item.cutoffGraceMinutes} minutos</dd></div>{item.actorId ? <div><dt>Responsable</dt><dd>{item.actorId}</dd></div> : null}</dl></details>)}</section><section><h4>Configuración de WhatsApp</h4>{history.data.whatsapp.length === 0 ? <p className="create-user-field-hint">Sin versiones registradas.</p> : history.data.whatsapp.map(item => <details className="settings-history-item" key={`whatsapp-${item.id}`}><summary>Versión {item.version} · {historyStatus(item.id, whatsappId, whatsappProgrammed)}</summary><dl><div><dt>Vigencia</dt><dd>{formatInstantDate(item.effectiveFrom)}</dd></div><div><dt>Registrada</dt><dd>{formatInstant(item.recordedAt)}</dd></div><div><dt>Tiempo de conversación</dt><dd>{item.conversationTtlSeconds} segundos</dd></div><div><dt>Tolerancia de recepción</dt><dd>{item.receiveToleranceSeconds} segundos</dd></div>{item.actorId ? <div><dt>Responsable</dt><dd>{item.actorId}</dd></div> : null}</dl></details>)}</section></div> : null}
  </dialog>;
}

export function GeneralSettingsTab() {
  const { current, programmed } = useSettings();
  const initialize = useInitializeSettings();
  const workforceSave = useSaveWorkforceSettings();
  const whatsappSave = useSaveWhatsappSettings();
  const workforce = current.data?.workforce;
  const whatsapp = current.data?.whatsapp;
  const [workforceValues, setWorkforceValues] = useState<Record<keyof WorkforceSettingsInput, string>>({ entryLateMinutes: '', exitEarlyMinutes: '', cutoffGraceMinutes: '' });
  const [whatsappValues, setWhatsappValues] = useState<Record<keyof WhatsappSettingsInput, string>>({ conversationTtlSeconds: '', receiveToleranceSeconds: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => { if (workforce) setWorkforceValues({ entryLateMinutes: numberValue(workforce.entryLateMinutes), exitEarlyMinutes: numberValue(workforce.exitEarlyMinutes), cutoffGraceMinutes: numberValue(workforce.cutoffGraceMinutes) }); }, [workforce]);
  useEffect(() => { if (whatsapp) setWhatsappValues({ conversationTtlSeconds: numberValue(whatsapp.conversationTtlSeconds), receiveToleranceSeconds: numberValue(whatsapp.receiveToleranceSeconds) }); }, [whatsapp]);
  if (current.isPending) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="status">Cargando configuración…</p></section>;
  if (current.isError) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="alert">{settingsError(current.error)} <button type="button" onClick={() => void current.refetch()}>Reintentar</button></p></section>;
  if (!workforce || !whatsapp) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p>La instalación todavía no tiene configuración inicial.</p><p className="create-user-field-hint">La inicialización crea los valores iniciales definidos por el backend y sólo puede ejecutarse una vez.</p><button type="button" className="settings-primary" disabled={initialize.isPending} onClick={() => { setError(''); initialize.mutate(undefined, { onSuccess: () => setNotice('Configuración inicial creada correctamente.'), onError: errorValue => setError(settingsError(errorValue)) }); }}>{initialize.isPending ? 'Inicializando…' : 'Inicializar configuración'}</button>{notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}</section>;
  const busy = workforceSave.isPending || whatsappSave.isPending;
  const resetWorkforce = () => setWorkforceValues({ entryLateMinutes: numberValue(workforce.entryLateMinutes), exitEarlyMinutes: numberValue(workforce.exitEarlyMinutes), cutoffGraceMinutes: numberValue(workforce.cutoffGraceMinutes) });
  const resetWhatsapp = () => setWhatsappValues({ conversationTtlSeconds: numberValue(whatsapp.conversationTtlSeconds), receiveToleranceSeconds: numberValue(whatsapp.receiveToleranceSeconds) });
  return <section aria-labelledby="settings-general-title"><div className="settings-toolbar"><h2 id="settings-general-title">Configuración general</h2></div>{notice ? <p role="status">{notice}</p> : null}{error ? <p className="create-user-error" role="alert">{error}</p> : null}{programmed.isError ? <p role="alert">No se pudieron consultar las configuraciones programadas. {settingsError(programmed.error)}</p> : null}
    <div className="settings-general-grid">
      <form className="settings-card settings-config-card" onSubmit={event => { event.preventDefault(); const input = validWorkforce(workforceValues); if (!input) { setError('Usa números enteros entre 0 y 1,440 minutos.'); return; } setError(''); setNotice(''); workforceSave.mutate(input, { onSuccess: version => setNotice(`Asistencia guardada. La versión ${version.version} entrará en vigor el ${version.effectiveFromDate}.`), onError: errorValue => setError(settingsError(errorValue)) }); }}><div className="settings-config-heading"><h3>Reglas laborales</h3><span>Vigente</span></div><p className="create-user-field-hint">Tolerancias y cierre automático aplicados según la fecha local de la instalación.</p><fieldset className="create-user-fields" disabled={busy}><Field label="Tolerancia de entrada tardía" value={workforceValues.entryLateMinutes} min={0} max={1440} unit="minutos" onChange={value => setWorkforceValues({ ...workforceValues, entryLateMinutes: value })} /><Field label="Tolerancia de salida anticipada" value={workforceValues.exitEarlyMinutes} min={0} max={1440} unit="minutos" onChange={value => setWorkforceValues({ ...workforceValues, exitEarlyMinutes: value })} /><Field label="Gracia para cierre de jornada" value={workforceValues.cutoffGraceMinutes} min={0} max={1440} unit="minutos" onChange={value => setWorkforceValues({ ...workforceValues, cutoffGraceMinutes: value })} /></fieldset><div className="create-user-actions"><button type="button" disabled={busy} onClick={resetWorkforce}>Cancelar</button><button type="submit" className="settings-primary" disabled={busy}>{workforceSave.isPending ? 'Guardando…' : 'Guardar cambios'}</button></div></form>
      <form className="settings-card settings-config-card" onSubmit={event => { event.preventDefault(); const input = validWhatsapp(whatsappValues); if (!input) { setError('Usa números enteros entre 60 y 2,592,000 segundos.'); return; } setError(''); setNotice(''); whatsappSave.mutate(input, { onSuccess: version => setNotice(`WhatsApp guardado. La versión ${version.version} entró en vigor el ${new Date(version.effectiveFrom).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC.`), onError: errorValue => setError(settingsError(errorValue)) }); }}><div className="settings-config-heading"><h3>Configuración de WhatsApp</h3><span>Vigente</span></div><p className="create-user-field-hint">Controla la vigencia de las conversaciones y el margen de recepción.</p><fieldset className="create-user-fields" disabled={busy}><Field label="Tiempo de conversación" value={whatsappValues.conversationTtlSeconds} min={60} max={2592000} unit="segundos" onChange={value => setWhatsappValues({ ...whatsappValues, conversationTtlSeconds: value })} /><Field label="Tolerancia de recepción" value={whatsappValues.receiveToleranceSeconds} min={60} max={2592000} unit="segundos" onChange={value => setWhatsappValues({ ...whatsappValues, receiveToleranceSeconds: value })} /></fieldset><div className="create-user-actions"><button type="button" disabled={busy} onClick={resetWhatsapp}>Cancelar</button><button type="submit" className="settings-primary" disabled={busy}>{whatsappSave.isPending ? 'Guardando…' : 'Guardar cambios'}</button></div></form>
    </div><p className="settings-installation-note" role="note"><span aria-hidden="true">ⓘ</span><span>Las fechas laborales se calculan según la zona horaria de la instalación</span></p>
    {programmed.data && (programmed.data.workforce.length || programmed.data.whatsapp.length) ? <section className="settings-card settings-scheduled-card"><div className="settings-config-heading"><h3>Cambios programados</h3><span>Próximamente</span></div><div className="settings-scheduled-list">{programmed.data.workforce.map(item => <p key={item.id}><strong>Asistencia</strong><span>Versión {item.version}</span><time dateTime={item.effectiveFromDate}>Entra en vigor: {formatDateOnly(item.effectiveFromDate)}</time></p>)}{programmed.data.whatsapp.map(item => <p key={item.id}><strong>WhatsApp</strong><span>Versión {item.version}</span><time dateTime={item.effectiveFrom}>Entra en vigor: {formatInstantDate(item.effectiveFrom)}</time></p>)}</div></section> : null}
    <section className="settings-card settings-history-card"><div className="settings-history-card-icon" aria-hidden="true">▤</div><div><h3>Historial de configuración</h3><p className="create-user-field-hint">Consulta las versiones vigentes, anteriores y programadas.</p></div><button type="button" className="settings-card-action" onClick={() => setHistoryOpen(true)}>Ver historial</button></section>
    <SettingsHistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} workforceId={workforce.id} whatsappId={whatsapp.id} programmedWorkforce={programmed.data?.workforce.map(item => item.id) ?? []} programmedWhatsapp={programmed.data?.whatsapp.map(item => item.id) ?? []} />
  </section>;
}
