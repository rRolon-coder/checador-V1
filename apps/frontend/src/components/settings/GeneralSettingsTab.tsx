import { useEffect, useRef, useState } from 'react';
import { workforceSettingsInputSchema, type WorkforceSettingsInput } from '@checador/contracts';
import { settingsError, useInitializeSettings, useSaveWorkforceSettings, useSettings, useSettingsHistory } from './useSettings';

type NumericField = 'entryLateMinutes' | 'exitEarlyMinutes' | 'cutoffGraceMinutes' | 'mealReturnToleranceMinutes' | 'mealReturnReminderMinutes' | 'checkOutReminderMinutes';
type WorkforceForm = Record<NumericField, string> & { weeklyHours: string; weeklyMinutes: string; mealStartReminderEnabled: boolean; mealReturnReminderEnabled: boolean; checkOutReminderEnabled: boolean };
const emptyForm: WorkforceForm = { entryLateMinutes: '', exitEarlyMinutes: '', cutoffGraceMinutes: '', mealReturnToleranceMinutes: '', weeklyHours: '', weeklyMinutes: '', mealReturnReminderMinutes: '', checkOutReminderMinutes: '', mealStartReminderEnabled: false, mealReturnReminderEnabled: false, checkOutReminderEnabled: false };
function numberValue(value: number | undefined) { return value === undefined ? '' : String(value); }
function parseNumber(value: string) { return /^\d+$/.test(value) ? Number(value) : NaN; }
function weeklyFields(value: number | undefined) { return value === undefined ? { weeklyHours: '', weeklyMinutes: '' } : { weeklyHours: String(Math.floor(value / 60)), weeklyMinutes: String(value % 60) }; }
function fromWorkforce(value: WorkforceSettingsInput): WorkforceForm { return { entryLateMinutes: numberValue(value.entryLateMinutes), exitEarlyMinutes: numberValue(value.exitEarlyMinutes), cutoffGraceMinutes: numberValue(value.cutoffGraceMinutes), mealReturnToleranceMinutes: numberValue(value.mealReturnToleranceMinutes), ...weeklyFields(value.weeklyOrdinaryLimitMinutes), mealStartReminderEnabled: value.mealStartReminderEnabled ?? false, mealReturnReminderEnabled: value.mealReturnReminderEnabled ?? false, checkOutReminderEnabled: value.checkOutReminderEnabled ?? false, mealReturnReminderMinutes: numberValue(value.mealReturnReminderMinutes), checkOutReminderMinutes: numberValue(value.checkOutReminderMinutes) }; }
function toInput(values: WorkforceForm): WorkforceSettingsInput | null { const input: Record<string, unknown> = { entryLateMinutes: parseNumber(values.entryLateMinutes), exitEarlyMinutes: parseNumber(values.exitEarlyMinutes), cutoffGraceMinutes: parseNumber(values.cutoffGraceMinutes), mealStartReminderEnabled: values.mealStartReminderEnabled, mealReturnReminderEnabled: values.mealReturnReminderEnabled, checkOutReminderEnabled: values.checkOutReminderEnabled }; if (values.mealReturnToleranceMinutes !== '') input.mealReturnToleranceMinutes = parseNumber(values.mealReturnToleranceMinutes); if (values.mealReturnReminderMinutes !== '') input.mealReturnReminderMinutes = parseNumber(values.mealReturnReminderMinutes); if (values.checkOutReminderMinutes !== '') input.checkOutReminderMinutes = parseNumber(values.checkOutReminderMinutes); if (values.weeklyHours !== '' || values.weeklyMinutes !== '') { if (values.weeklyHours === '' || values.weeklyMinutes === '') return null; input.weeklyOrdinaryLimitMinutes = parseNumber(values.weeklyHours) * 60 + parseNumber(values.weeklyMinutes); } const parsed = workforceSettingsInputSchema.safeParse(input); return parsed.success ? parsed.data : null; }
function minutesLabel(value: number | undefined) { return value === undefined ? 'No configurado' : `${Math.floor(value / 60)} h ${value % 60} min`; }
function Field({ label, value, min, max, unit, onChange }: { label: string; value: string; min: number; max: number; unit: string; onChange: (value: string) => void }) { return <label className="create-user-field">{label}<span className="settings-number-field"><input type="number" min={min} max={max} step={1} inputMode="numeric" value={value} onChange={event => onChange(event.target.value)} /><small>{unit}</small></span></label>; }
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) { return <label className="settings-toggle"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />{label}</label>; }
function historyStatus(id: string, currentId: string | undefined, programmedIds: Set<string>) { return id === currentId ? 'Vigente' : programmedIds.has(id) ? 'Programada' : 'Anterior'; }
function formatInstant(value: string) { return new Date(value).toLocaleString('es-MX', { timeZone: 'UTC' }) + ' UTC'; }
function formatDateOnly(value: string) { const [year, month, day] = value.slice(0, 10).split('-'); return year && month && day ? `${day}/${month}/${year}` : value; }
function reminderLabel(enabled: boolean) { return enabled ? 'Activado' : 'Desactivado'; }

function SettingsHistoryDialog({ open, onClose, workforceId, programmedWorkforce }: { open: boolean; onClose: () => void; workforceId: string; programmedWorkforce: string[] }) { const dialog = useRef<HTMLDialogElement>(null); const history = useSettingsHistory(open); useEffect(() => { if (!open) return; const element = dialog.current; if (!element) return; element.showModal(); return () => { if (element.open) element.close(); }; }, [open]); if (!open) return null; const programmed = new Set(programmedWorkforce); return <dialog ref={dialog} className="create-user-modal settings-modal settings-history-modal" aria-labelledby="settings-history-title" onCancel={event => { event.preventDefault(); onClose(); }}><button className="settings-modal-close" type="button" aria-label="Cerrar historial" onClick={onClose}>×</button><h2 id="settings-history-title">Historial de configuración</h2><p className="settings-modal-description">Consulta las versiones laborales registradas y su vigencia. Este historial es de sólo lectura.</p>{history.isPending ? <p role="status">Cargando historial…</p> : history.isError ? <p role="alert">{settingsError(history.error)} <button type="button" onClick={() => void history.refetch()}>Reintentar</button></p> : null}{history.data && history.data.workforce.length === 0 ? <p role="status">No hay versiones de configuración laboral registradas.</p> : null}{history.data?.workforce.length ? <section className="settings-history-groups"><section><h4>Reglas laborales</h4>{history.data.workforce.map(item => <details className="settings-history-item" key={item.id}><summary>Versión {item.version} · {historyStatus(item.id, workforceId, programmed)}</summary><dl><div><dt>Vigencia</dt><dd>{formatDateOnly(item.effectiveFromDate)}</dd></div><div><dt>Registrada</dt><dd>{formatInstant(item.recordedAt)}</dd></div><div><dt>Tolerancia de entrada</dt><dd>{item.entryLateMinutes} minutos</dd></div><div><dt>Tolerancia de salida</dt><dd>{item.exitEarlyMinutes} minutos</dd></div><div><dt>Gracia de cierre</dt><dd>{item.cutoffGraceMinutes} minutos</dd></div><div><dt>Límite ordinario semanal</dt><dd>{minutesLabel(item.weeklyOrdinaryLimitMinutes)}</dd></div><div><dt>Tolerancia de regreso de comida</dt><dd>{item.mealReturnToleranceMinutes ?? 'No configurada'} minutos</dd></div><div><dt>Recordatorio de inicio de comida</dt><dd>{reminderLabel(item.mealStartReminderEnabled ?? false)}</dd></div><div><dt>Recordatorio de regreso de comida</dt><dd>{reminderLabel(item.mealReturnReminderEnabled ?? false)}{item.mealReturnReminderMinutes ? ` · ${item.mealReturnReminderMinutes} min antes` : ''}</dd></div><div><dt>Recordatorio de salida</dt><dd>{reminderLabel(item.checkOutReminderEnabled ?? false)}{item.checkOutReminderMinutes ? ` · ${item.checkOutReminderMinutes} min antes` : ''}</dd></div>{item.actorId ? <div><dt>Responsable</dt><dd>{item.actorId}</dd></div> : null}</dl></details>)}</section></section> : null}</dialog>; }

export function GeneralSettingsTab() {
  const { current, programmed } = useSettings();
  const initialize = useInitializeSettings();
  const workforceSave = useSaveWorkforceSettings();
  const workforce = current.data?.workforce;
  const scheduledWorkforce = programmed.data?.workforce ?? [];
  const [values, setValues] = useState<WorkforceForm>(emptyForm);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (workforce) setValues(fromWorkforce(workforce));
  }, [workforce]);

  if (current.isPending) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="status">Cargando configuración…</p></section>;
  if (current.isError) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="alert">{settingsError(current.error)} <button type="button" onClick={() => void current.refetch()}>Reintentar</button></p></section>;
  if (!workforce) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p>La instalación todavía no tiene configuración inicial de jornada laboral.</p><p className="create-user-field-hint">La inicialización crea los valores iniciales definidos por el backend y sólo puede ejecutarse una vez.</p><button type="button" className="settings-primary" disabled={initialize.isPending} onClick={() => { setError(''); initialize.mutate(undefined, { onSuccess: () => setNotice('Configuración inicial creada correctamente.'), onError: errorValue => setError(settingsError(errorValue)) }); }}>{initialize.isPending ? 'Inicializando…' : 'Inicializar configuración'}</button>{notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}</section>;

  const set = (key: keyof WorkforceForm, value: string | boolean) => setValues(previous => ({ ...previous, [key]: value }));
  const reset = () => setValues(fromWorkforce(workforce));
  const busy = workforceSave.isPending;
  const nextScheduled = scheduledWorkforce[0];

  return <section aria-labelledby="settings-general-title">
    <div className="settings-toolbar">
      <h2 id="settings-general-title">Configuración general</h2>
      <button type="button" className="settings-card-action settings-history-top-action" onClick={() => setHistoryOpen(true)}><span aria-hidden="true">▤</span>Ver historial</button>
    </div>
    {nextScheduled ? <p className="settings-scheduled-notice" role="status"><span aria-hidden="true">ⓘ</span><span>La versión {nextScheduled.version} de las reglas laborales entrará en vigor el {formatDateOnly(nextScheduled.effectiveFromDate)}</span></p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {error ? <p className="create-user-error" role="alert">{error}</p> : null}
    {programmed.isError ? <p role="alert">No se pudieron consultar las configuraciones programadas. {settingsError(programmed.error)}</p> : null}
    <div className="settings-general-grid">
      <form className="settings-card settings-config-card" onSubmit={event => {
        event.preventDefault();
        const input = toInput(values);
        if (!input) { setError('Revisa los valores: usa enteros válidos y completa las anticipaciones de recordatorio.'); return; }
        setError('');
        setNotice('');
        workforceSave.mutate(input, {
          onSuccess: version => setNotice(`Asistencia guardada. La versión ${version.version} entrará en vigor el ${version.effectiveFromDate}.`),
          onError: errorValue => setError(settingsError(errorValue))
        });
      }}>
        <div className="settings-config-heading"><h3>Asistencia y tolerancias</h3><span>Vigente</span></div>
        <p className="create-user-field-hint">Los valores se aplican según la fecha local de la instalación.</p>
        <fieldset className="create-user-fields" disabled={busy}><Field label="Tolerancia de entrada tardía" value={values.entryLateMinutes} min={0} max={1440} unit="minutos" onChange={value => set('entryLateMinutes', value)} /><Field label="Tolerancia de salida anticipada" value={values.exitEarlyMinutes} min={0} max={1440} unit="minutos" onChange={value => set('exitEarlyMinutes', value)} /><Field label="Gracia para cierre de jornada" value={values.cutoffGraceMinutes} min={0} max={1440} unit="minutos" onChange={value => set('cutoffGraceMinutes', value)} /><Field label="Tolerancia de regreso de comida" value={values.mealReturnToleranceMinutes} min={0} max={1440} unit="minutos" onChange={value => set('mealReturnToleranceMinutes', value)} /></fieldset>
        <div className="settings-config-heading"><h3>Límite de jornada semanal</h3></div>
        <p className="create-user-field-hint">Se envía al backend como minutos. No se modifican automáticamente los horarios incompatibles.</p>
        <fieldset className="create-user-fields settings-weekly-fields" disabled={busy}><Field label="Horas ordinarias semanales" value={values.weeklyHours} min={0} max={168} unit="horas" onChange={value => set('weeklyHours', value)} /><Field label="Minutos adicionales" value={values.weeklyMinutes} min={0} max={59} unit="minutos" onChange={value => set('weeklyMinutes', value)} /></fieldset>
        <div className="settings-config-heading"><h3>Recordatorios de asistencia</h3></div>
        <p className="create-user-field-hint">Activar una regla no garantiza la entrega: Web Push se integrará en un bloque posterior.</p>
        <fieldset className="create-user-fields" disabled={busy}><Toggle label="Recordatorio de inicio de comida" checked={values.mealStartReminderEnabled} onChange={value => set('mealStartReminderEnabled', value)} /><Toggle label="Recordatorio de regreso de comida" checked={values.mealReturnReminderEnabled} onChange={value => set('mealReturnReminderEnabled', value)} /><Field label="Anticipación de regreso de comida" value={values.mealReturnReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('mealReturnReminderMinutes', value)} /><Toggle label="Recordatorio de salida" checked={values.checkOutReminderEnabled} onChange={value => set('checkOutReminderEnabled', value)} /><Field label="Anticipación de salida" value={values.checkOutReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('checkOutReminderMinutes', value)} /></fieldset>
        <p className="settings-installation-note" role="note"><span aria-hidden="true">ⓘ</span><span>Las fechas laborales se calculan según la zona horaria de la instalación</span></p>
        <div className="create-user-actions"><button type="button" disabled={busy} onClick={reset}>Restablecer</button><button type="submit" className="settings-primary" disabled={busy}>{busy ? 'Guardando…' : 'Aplicar cambios'}</button></div>
      </form>
    </div>
    <SettingsHistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} workforceId={workforce.id} programmedWorkforce={scheduledWorkforce.map(item => item.id)} />
  </section>;
}
