import { useEffect, useRef, useState } from 'react';
import { rateInputSchema, workforceSettingsInputSchema, type WorkforceSettingsInput } from '@checador/contracts';
import { settingsError, useInitializeSettings, useOvertimeRates, useSaveOvertimeRate, useSaveWorkforceSettings, useSettings, useSettingsHistory } from './useSettings';
import historyIcon from '../../assets/icons/Menu/Historial.svg';

type NumericField = 'entryLateMinutes' | 'exitEarlyMinutes' | 'cutoffGraceMinutes' | 'mealReturnToleranceMinutes' | 'mealReturnReminderMinutes' | 'checkOutReminderMinutes' | 'overtimeAvailableReminderMinutes' | 'overtimeLimitReminderMinutes';
type WorkforceForm = Record<NumericField, string> & { weeklyHours: string; weeklyMinutes: string; overtimeWeeklyHours: string; overtimeWeeklyMinutes: string; overtimeNoWeeklyLimit: boolean; mealStartReminderEnabled: boolean; mealReturnReminderEnabled: boolean; checkOutReminderEnabled: boolean; overtimeAvailableReminderEnabled: boolean; overtimeLimitReminderEnabled: boolean };
const emptyForm: WorkforceForm = { entryLateMinutes: '', exitEarlyMinutes: '', cutoffGraceMinutes: '', mealReturnToleranceMinutes: '', weeklyHours: '', weeklyMinutes: '', overtimeWeeklyHours: '', overtimeWeeklyMinutes: '', overtimeNoWeeklyLimit: true, mealReturnReminderMinutes: '', checkOutReminderMinutes: '', overtimeAvailableReminderMinutes: '', overtimeLimitReminderMinutes: '', mealStartReminderEnabled: false, mealReturnReminderEnabled: false, checkOutReminderEnabled: false, overtimeAvailableReminderEnabled: false, overtimeLimitReminderEnabled: false };
function numberValue(value: number | null | undefined) { return value === undefined || value === null ? '' : String(value); }
function parseNumber(value: string) { return /^\d+$/.test(value) ? Number(value) : NaN; }
function weeklyFields(value: number | null | undefined) { return value === undefined || value === null ? { weeklyHours: '', weeklyMinutes: '' } : { weeklyHours: String(Math.floor(value / 60)), weeklyMinutes: String(value % 60) }; }
function overtimeWeeklyFields(value: number | null | undefined) { return value === null || value === undefined ? { overtimeWeeklyHours: '', overtimeWeeklyMinutes: '', overtimeNoWeeklyLimit: true } : { overtimeWeeklyHours: String(Math.floor(value / 60)), overtimeWeeklyMinutes: String(value % 60), overtimeNoWeeklyLimit: false }; }
function fromWorkforce(value: WorkforceSettingsInput): WorkforceForm { return { entryLateMinutes: numberValue(value.entryLateMinutes), exitEarlyMinutes: numberValue(value.exitEarlyMinutes), cutoffGraceMinutes: numberValue(value.cutoffGraceMinutes), mealReturnToleranceMinutes: numberValue(value.mealReturnToleranceMinutes), ...weeklyFields(value.weeklyOrdinaryLimitMinutes), ...overtimeWeeklyFields(value.weeklyOvertimeLimitMinutes), mealStartReminderEnabled: value.mealStartReminderEnabled ?? false, mealReturnReminderEnabled: value.mealReturnReminderEnabled ?? false, checkOutReminderEnabled: value.checkOutReminderEnabled ?? false, overtimeAvailableReminderEnabled: value.overtimeAvailableReminderEnabled ?? false, overtimeLimitReminderEnabled: value.overtimeLimitReminderEnabled ?? false, mealReturnReminderMinutes: numberValue(value.mealReturnReminderMinutes), checkOutReminderMinutes: numberValue(value.checkOutReminderMinutes), overtimeAvailableReminderMinutes: numberValue(value.overtimeAvailableReminderMinutes), overtimeLimitReminderMinutes: numberValue(value.overtimeLimitReminderMinutes) }; }
function toInput(values: WorkforceForm): WorkforceSettingsInput | null { const input: Record<string, unknown> = { entryLateMinutes: parseNumber(values.entryLateMinutes), exitEarlyMinutes: parseNumber(values.exitEarlyMinutes), cutoffGraceMinutes: parseNumber(values.cutoffGraceMinutes), mealStartReminderEnabled: values.mealStartReminderEnabled, mealReturnReminderEnabled: values.mealReturnReminderEnabled, checkOutReminderEnabled: values.checkOutReminderEnabled, overtimeAvailableReminderEnabled: values.overtimeAvailableReminderEnabled, overtimeLimitReminderEnabled: values.overtimeLimitReminderEnabled }; if (values.mealReturnToleranceMinutes !== '') input.mealReturnToleranceMinutes = parseNumber(values.mealReturnToleranceMinutes); if (values.mealReturnReminderMinutes !== '') input.mealReturnReminderMinutes = parseNumber(values.mealReturnReminderMinutes); if (values.checkOutReminderMinutes !== '') input.checkOutReminderMinutes = parseNumber(values.checkOutReminderMinutes); if (values.overtimeAvailableReminderMinutes !== '') input.overtimeAvailableReminderMinutes = parseNumber(values.overtimeAvailableReminderMinutes); if (values.overtimeLimitReminderMinutes !== '') input.overtimeLimitReminderMinutes = parseNumber(values.overtimeLimitReminderMinutes); if (values.weeklyHours !== '' || values.weeklyMinutes !== '') { if (values.weeklyHours === '' || values.weeklyMinutes === '') return null; input.weeklyOrdinaryLimitMinutes = parseNumber(values.weeklyHours) * 60 + parseNumber(values.weeklyMinutes); } if (values.overtimeNoWeeklyLimit) input.weeklyOvertimeLimitMinutes = null; else { if (values.overtimeWeeklyHours === '' || values.overtimeWeeklyMinutes === '') return null; const overtimeMinutes = parseNumber(values.overtimeWeeklyHours) * 60 + parseNumber(values.overtimeWeeklyMinutes); if (overtimeMinutes < 1 || overtimeMinutes > 1680) return null; input.weeklyOvertimeLimitMinutes = overtimeMinutes; } const parsed = workforceSettingsInputSchema.safeParse(input); return parsed.success ? parsed.data : null; }
function minutesLabel(value: number | null | undefined) { return value === undefined ? 'No configurado' : value === null ? 'Sin límite' : `${Math.floor(value / 60)} h ${value % 60} min`; }
function Field({ label, value, min, max, unit, onChange }: { label: string; value: string; min: number; max: number; unit: string; onChange: (value: string) => void }) { return <label className="create-user-field">{label}<span className="settings-number-field"><input type="number" min={min} max={max} step={1} inputMode="numeric" value={value} onChange={event => onChange(event.target.value)} /><small>{unit}</small></span></label>; }
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) { return <label className="settings-toggle"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />{label}</label>; }
function historyStatus(id: string, currentId: string | undefined, programmedIds: Set<string>) { return id === currentId ? 'Vigente' : programmedIds.has(id) ? 'Programada' : 'Anterior'; }
function formatInstant(value: string) { return new Date(value).toLocaleString('es-MX', { timeZone: 'UTC' }) + ' UTC'; }
function formatDateOnly(value: string) { const [year, month, day] = value.slice(0, 10).split('-'); return year && month && day ? `${day}/${month}/${year}` : value; }
function reminderLabel(enabled: boolean) { return enabled ? 'Activado' : 'Desactivado'; }
function rateStatus(effectiveFromDate: string, currentDate: string | undefined) { return currentDate === undefined ? 'Programada' : effectiveFromDate > currentDate ? 'Programada' : effectiveFromDate === currentDate ? 'Vigente' : 'Anterior'; }

function SettingsHistoryDialog({ open, onClose, workforceId, programmedWorkforce }: { open: boolean; onClose: () => void; workforceId: string; programmedWorkforce: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const history = useSettingsHistory(open);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, [open]);
  if (!open) return null;
  const programmed = new Set(programmedWorkforce);
  return <dialog ref={dialog} className="create-user-modal settings-modal settings-history-modal" aria-labelledby="settings-history-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <button className="settings-modal-close" type="button" aria-label="Cerrar historial" onClick={onClose}>×</button>
    <h2 id="settings-history-title">Historial de configuración</h2>
    <p className="settings-modal-description">Consulta las versiones laborales registradas y su vigencia. Este historial es de sólo lectura.</p>
    {history.isPending ? <p role="status">Cargando historial…</p> : history.isError ? <p role="alert">{settingsError(history.error)} <button type="button" onClick={() => void history.refetch()}>Reintentar</button></p> : null}
    {history.data && history.data.workforce.length === 0 ? <p role="status">No hay versiones de configuración laboral registradas.</p> : null}
    {history.data?.workforce.length ? <section className="settings-history-groups"><section><h4>Reglas laborales</h4>{history.data.workforce.map(item => <details className="settings-history-item" key={item.id}>
      <summary>Versión {item.version} · {historyStatus(item.id, workforceId, programmed)}</summary>
      <dl>
        <div><dt>Vigencia</dt><dd>{formatDateOnly(item.effectiveFromDate)}</dd></div>
        <div><dt>Registrada</dt><dd>{formatInstant(item.recordedAt)}</dd></div>
        <div><dt>Tolerancia de entrada</dt><dd>{item.entryLateMinutes} minutos</dd></div>
        <div><dt>Tolerancia de salida</dt><dd>{item.exitEarlyMinutes} minutos</dd></div>
        <div><dt>Gracia de cierre</dt><dd>{item.cutoffGraceMinutes} minutos</dd></div>
        <div><dt>Límite ordinario semanal</dt><dd>{minutesLabel(item.weeklyOrdinaryLimitMinutes)}</dd></div>
        <div><dt>Límite semanal de horas extra</dt><dd>{minutesLabel(item.weeklyOvertimeLimitMinutes)}</dd></div>
        <div><dt>Límite diario de horas extra</dt><dd>4 h</dd></div>
        <div><dt>Recordatorio de disponibilidad de horas extra</dt><dd>{reminderLabel(item.overtimeAvailableReminderEnabled ?? false)}{item.overtimeAvailableReminderMinutes ? ` · ${item.overtimeAvailableReminderMinutes} min antes` : ''}</dd></div>
        <div><dt>Recordatorio de límite de horas extra</dt><dd>{reminderLabel(item.overtimeLimitReminderEnabled ?? false)}{item.overtimeLimitReminderMinutes ? ` · ${item.overtimeLimitReminderMinutes} min antes` : ''}</dd></div>
        <div><dt>Tolerancia de regreso de comida</dt><dd>{item.mealReturnToleranceMinutes ?? 'No configurada'} minutos</dd></div>
        <div><dt>Recordatorio de inicio de comida</dt><dd>{reminderLabel(item.mealStartReminderEnabled ?? false)}</dd></div>
        <div><dt>Recordatorio de regreso de comida</dt><dd>{reminderLabel(item.mealReturnReminderEnabled ?? false)}{item.mealReturnReminderMinutes ? ` · ${item.mealReturnReminderMinutes} min antes` : ''}</dd></div>
        <div><dt>Recordatorio de salida</dt><dd>{reminderLabel(item.checkOutReminderEnabled ?? false)}{item.checkOutReminderMinutes ? ` · ${item.checkOutReminderMinutes} min antes` : ''}</dd></div>
        {item.actorId ? <div><dt>Responsable</dt><dd>{item.actorId}</dd></div> : null}
      </dl>
    </details>)}</section></section> : null}
  </dialog>;
}

export function GeneralSettingsTab() {
  const { current, programmed } = useSettings();
  const initialize = useInitializeSettings();
  const workforceSave = useSaveWorkforceSettings();
  const overtimeRates = useOvertimeRates(Boolean(current.data?.workforce));
  const overtimeRateSave = useSaveOvertimeRate();
  const workforce = current.data?.workforce;
  const scheduledWorkforce = programmed.data?.workforce ?? [];
  const [values, setValues] = useState<WorkforceForm>(emptyForm);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rateValue, setRateValue] = useState('');
  const [rateError, setRateError] = useState('');
  const [rateNotice, setRateNotice] = useState('');
  const [rateHistoryOpen, setRateHistoryOpen] = useState(false);

  useEffect(() => {
    if (workforce) setValues(fromWorkforce(workforce));
  }, [workforce]);
  useEffect(() => {
    setRateValue(overtimeRates.current.data?.hourlyRate ?? '');
  }, [overtimeRates.current.data?.id, overtimeRates.current.data?.hourlyRate]);

  if (current.isPending) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="status">Cargando configuración…</p></section>;
  if (current.isError) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p role="alert">{settingsError(current.error)} <button type="button" onClick={() => void current.refetch()}>Reintentar</button></p></section>;
  if (!workforce) return <section aria-labelledby="settings-general-title"><h2 id="settings-general-title">Configuración general</h2><p>La instalación todavía no tiene configuración inicial de jornada laboral.</p><p className="create-user-field-hint">Configura los valores iniciales para comenzar a administrar las jornadas.</p><button type="button" className="settings-primary" disabled={initialize.isPending} onClick={() => { setError(''); initialize.mutate(undefined, { onSuccess: () => setNotice('Configuración inicial creada correctamente.'), onError: errorValue => setError(settingsError(errorValue)) }); }}>{initialize.isPending ? 'Inicializando…' : 'Inicializar configuración'}</button>{notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}</section>;

  const set = (key: keyof WorkforceForm, value: string | boolean) => setValues(previous => ({ ...previous, [key]: value }));
  const reset = () => setValues(fromWorkforce(workforce));
  const busy = workforceSave.isPending;
  const rateBusy = overtimeRateSave.isPending;
  const nextScheduled = scheduledWorkforce[0];
  const currentRateDate = overtimeRates.current.data?.effectiveFromDate;
  const saveRate = () => {
    const parsed = rateInputSchema.safeParse({ currency: 'MXN', hourlyRate: rateValue });
    if (!parsed.success) { setRateError('La tarifa debe ser positiva y tener exactamente dos decimales, por ejemplo 100.00.'); return; }
    setRateError('');
    setRateNotice('');
    overtimeRateSave.mutate(parsed.data, {
      onSuccess: rate => setRateNotice(`Tarifa guardada. La versión entrará en vigor el ${formatDateOnly(rate.effectiveFromDate)}.`),
      onError: error => setRateError(settingsError(error)),
    });
  };

  return <section aria-labelledby="settings-general-title">
    <div className="settings-toolbar">
      <h2 id="settings-general-title">Configuración general</h2>
      <button type="button" className="settings-card-action settings-history-top-action" onClick={() => setHistoryOpen(true)}><img src={historyIcon} alt="" />Historial de configuración</button>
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
          onSuccess: version => setNotice(`Configuración guardada. La versión ${version.version} entrará en vigor el ${version.effectiveFromDate}.`),
          onError: errorValue => setError(settingsError(errorValue))
        });
      }}>
        <div className="settings-config-column settings-config-column-left">
          <div className="settings-config-heading"><h3>Asistencia y tolerancias</h3><span>Vigente</span></div>
          <p className="create-user-field-hint">Los valores se aplican según la fecha local de la instalación.</p>
          <fieldset className="create-user-fields" disabled={busy}><Field label="Tolerancia de entrada tardía" value={values.entryLateMinutes} min={0} max={1440} unit="minutos" onChange={value => set('entryLateMinutes', value)} /><Field label="Tolerancia de salida anticipada" value={values.exitEarlyMinutes} min={0} max={1440} unit="minutos" onChange={value => set('exitEarlyMinutes', value)} /><Field label="Gracia para cierre de jornada" value={values.cutoffGraceMinutes} min={0} max={1440} unit="minutos" onChange={value => set('cutoffGraceMinutes', value)} /><Field label="Tolerancia de regreso de comida" value={values.mealReturnToleranceMinutes} min={0} max={1440} unit="minutos" onChange={value => set('mealReturnToleranceMinutes', value)} /></fieldset>
          <div className="settings-config-heading"><h3>Límite de jornada semanal</h3></div>
          <fieldset className="create-user-fields settings-weekly-fields" disabled={busy}><Field label="Horas ordinarias semanales" value={values.weeklyHours} min={0} max={168} unit="horas" onChange={value => set('weeklyHours', value)} /><Field label="Minutos adicionales" value={values.weeklyMinutes} min={0} max={59} unit="minutos" onChange={value => set('weeklyMinutes', value)} /></fieldset>
          <div className="settings-config-heading"><h3>Horas extraordinarias</h3></div>
          <fieldset className="create-user-fields" disabled={busy}>
            <p className="settings-readonly-value"><span>Límite diario de horas extra</span><strong>4 horas</strong></p>
            <Toggle label="Sin límite semanal de horas extra" checked={values.overtimeNoWeeklyLimit} onChange={value => set('overtimeNoWeeklyLimit', value)} />
            <fieldset className="create-user-fields settings-weekly-fields" disabled={busy || values.overtimeNoWeeklyLimit}><Field label="Horas extra semanales" value={values.overtimeWeeklyHours} min={0} max={28} unit="horas" onChange={value => set('overtimeWeeklyHours', value)} /><Field label="Minutos adicionales" value={values.overtimeWeeklyMinutes} min={0} max={59} unit="minutos" onChange={value => set('overtimeWeeklyMinutes', value)} /></fieldset>
            <Toggle label="Recordatorio de disponibilidad de horas extra" checked={values.overtimeAvailableReminderEnabled} onChange={value => set('overtimeAvailableReminderEnabled', value)} />
            <Field label="Anticipación de disponibilidad" value={values.overtimeAvailableReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('overtimeAvailableReminderMinutes', value)} />
            <Toggle label="Recordatorio de límite alcanzado" checked={values.overtimeLimitReminderEnabled} onChange={value => set('overtimeLimitReminderEnabled', value)} />
            <Field label="Anticipación de límite alcanzado" value={values.overtimeLimitReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('overtimeLimitReminderMinutes', value)} />
          </fieldset>
        </div>
        <div className="settings-config-column settings-config-column-right">
          <div className="settings-config-heading"><h3>Recordatorios de asistencia</h3></div>
          <fieldset className="create-user-fields" disabled={busy}><Toggle label="Recordatorio de inicio de comida" checked={values.mealStartReminderEnabled} onChange={value => set('mealStartReminderEnabled', value)} /><Toggle label="Recordatorio de regreso de comida" checked={values.mealReturnReminderEnabled} onChange={value => set('mealReturnReminderEnabled', value)} /><Field label="Anticipación de regreso de comida" value={values.mealReturnReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('mealReturnReminderMinutes', value)} /><Toggle label="Recordatorio de salida" checked={values.checkOutReminderEnabled} onChange={value => set('checkOutReminderEnabled', value)} /><Field label="Anticipación de salida" value={values.checkOutReminderMinutes} min={1} max={60} unit="minutos" onChange={value => set('checkOutReminderMinutes', value)} /></fieldset>
          <div className="settings-config-heading"><h3>Tarifa de horas extra</h3></div>
          <p className="create-user-field-hint">Los cambios se aplican a partir del día siguiente.</p>
          <div className="settings-rate-editor">
            <label className="create-user-field" htmlFor="overtime-hourly-rate">Importe por hora<span className="settings-number-field"><input id="overtime-hourly-rate" type="text" inputMode="decimal" autoComplete="off" value={rateValue} onChange={event => setRateValue(event.target.value)} placeholder="100.00" /><small>MXN/h</small></span></label>
            {overtimeRates.current.isPending ? <p role="status">Consultando tarifa vigente…</p> : overtimeRates.current.isError ? <p role="alert">No se pudo consultar la tarifa vigente. {settingsError(overtimeRates.current.error)}</p> : <p className="settings-rate-status" role="status">{overtimeRates.current.data ? <>Vigente desde {formatDateOnly(overtimeRates.current.data.effectiveFromDate)}{rateValue !== overtimeRates.current.data.hourlyRate ? ` · Nueva tarifa: MXN ${rateValue || '—'}` : ''}</> : 'No existe una tarifa configurada.'}</p>}
            {rateError ? <p className="create-user-error" role="alert">{rateError}</p> : null}
            {rateNotice ? <p className="settings-rate-status" role="status">{rateNotice}</p> : null}
            <div className="settings-rate-actions"><div className="settings-rate-history"><button type="button" className="settings-card-action settings-rate-history-toggle" aria-expanded={rateHistoryOpen} aria-controls="overtime-rate-history" onClick={() => setRateHistoryOpen(value => !value)}><img src={historyIcon} alt="" />{rateHistoryOpen ? 'Ocultar historial de tarifas' : 'Historial de tarifas'}</button>{overtimeRates.history.isError ? <p className="settings-rate-history-panel" role="alert">No se pudo consultar el historial de tarifas. {settingsError(overtimeRates.history.error)}</p> : rateHistoryOpen ? <div id="overtime-rate-history" className="settings-rate-history-panel">{overtimeRates.history.isPending ? <p role="status">Cargando historial…</p> : overtimeRates.history.data?.length ? <ul>{overtimeRates.history.data.map(item => <li key={item.id}><span>MXN {item.hourlyRate}</span><span>{rateStatus(item.effectiveFromDate, currentRateDate)} · {formatDateOnly(item.effectiveFromDate)}</span></li>)}</ul> : <p>No hay versiones de tarifa registradas.</p>}</div> : null}</div><button type="button" className="settings-rate-save-button" disabled={rateBusy || overtimeRates.current.isPending} onClick={saveRate}>{rateBusy ? 'Guardando…' : 'Guardar tarifa'}</button></div>
          </div>
        </div>
        <p className="settings-installation-note" role="note"><span aria-hidden="true">ⓘ</span><span>Las fechas laborales se calculan según la zona horaria de la instalación</span></p>
        <div className="create-user-actions"><button type="button" disabled={busy} onClick={reset}>Restablecer</button><button type="submit" className="settings-primary" disabled={busy}>{busy ? 'Guardando…' : 'Aplicar cambios'}</button></div>
      </form>
    </div>
    <SettingsHistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} workforceId={workforce.id} programmedWorkforce={scheduledWorkforce.map(item => item.id)} />
  </section>;
}
