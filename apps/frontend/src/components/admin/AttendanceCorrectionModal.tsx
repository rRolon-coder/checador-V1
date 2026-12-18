import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { attendanceMovementTypeSchema } from '@checador/contracts';
import type { AttendanceEffectiveMovement, JustifyAttendanceRequest, CompleteAttendanceRequest, CorrectAttendanceRequest, InvalidateAttendanceRequest, RevokeJustificationRequest } from '@checador/contracts';
import { ApiClientError } from '../../api/client';
import { completeAttendance, correctAttendance, getAttendanceDetail, invalidateAttendance, justifyAttendance, revokeJustification } from '../../api/corrections';
import { getAttendanceTimezone } from '../../api/attendanceHistory';
import { userAttendanceQueryKey } from '../../api/userAttendance';
import { useAuth } from '../../auth/AuthContext';
import { ConfirmationModal } from '../feedback/ConfirmationModal';
import { movementPresentation } from '../../presentation/attendance';
import { MealSummary } from '../attendance/MealSummary';
import editIcon from '../../assets/icons/figma/attendance-correct.svg';
import entryIcon from '../../assets/icons/figma/attendance-complete.svg';
import invalidateIcon from '../../assets/icons/figma/attendance-invalidate.svg';
import searchIcon from '../../assets/icons/figma/attendance-justify.svg';
import manageAttendanceIcon from '../../assets/icons/figma/attendance-manage.svg';
import './CreateUserModal.css';
import './EditUserModal.css';
import { CustomSelect } from '../forms/CustomSelect';

type Action = 'REVOKE_JUSTIFICATION' | 'JUSTIFY' | 'COMPLETE' | 'CORRECT' | 'INVALIDATE';
type Scope = 'DAY' | 'MOVEMENT';
type EmployeeOption = { id: string; fullName: string; employeeNumber: string };
function errorMessage(error: unknown) { return error instanceof ApiClientError ? error.message : 'No fue posible confirmar la intervención. Revisa la conexión e intenta nuevamente.'; }
function isNotFound(error: unknown) { return error instanceof ApiClientError && error.status === 404 && error.response.code === 'ATTENDANCE_HISTORY_NOT_FOUND'; }
function isoFromLocal(value: string) { return value ? new Date(value).toISOString() : undefined; }
const interventionLabels: Record<Action, string> = { REVOKE_JUSTIFICATION: 'Revocar justificación', JUSTIFY: 'Justificar', COMPLETE: 'Completar', CORRECT: 'Corregir', INVALIDATE: 'Invalidar' };
type AttendanceHistoryDetail = Awaited<ReturnType<typeof getAttendanceDetail>>;
function effectiveMovement(detail: AttendanceHistoryDetail | null): AttendanceEffectiveMovement[] { return detail?.effective?.movements ?? []; }

export function AttendanceCorrectionModal({ employees, initialEmployeeId, initialDate, onClose, onCompleted }: { employees: EmployeeOption[]; initialEmployeeId?: string | undefined; initialDate?: string | undefined; onClose: () => void; onCompleted: () => void }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [employeeId, setEmployeeId] = useState(initialEmployeeId ?? '');
  const [workDate, setWorkDate] = useState(initialDate ?? '');
  const [action, setAction] = useState<Action | ''>('');
  const [scope, setScope] = useState<Scope>('DAY');
  const [movementId, setMovementId] = useState('');
  const [reason, setReason] = useState('');
  const [movementType, setMovementType] = useState('CHECK_OUT');
  const [effectiveAt, setEffectiveAt] = useState('');
  const [movementReason, setMovementReason] = useState('');
  const [changeType, setChangeType] = useState('');
  const [changeEffectiveAt, setChangeEffectiveAt] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [formError, setFormError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const detailQuery = useQuery({ queryKey: ['admin-attendance', 'correction-detail', employeeId, workDate], queryFn: () => getAttendanceDetail(employeeId, workDate), enabled: Boolean(employeeId && workDate), retry: false });
  const timezoneQuery = useQuery({ queryKey: ['admin-attendance', 'timezone'], queryFn: getAttendanceTimezone, staleTime: 5 * 60_000 });
  const detail = detailQuery.data ?? null;
  const movements = useMemo(() => effectiveMovement(detail), [detail]);
  const revision = detail?.effective?.revision ?? 0;
  const mutation = useMutation({
    mutationFn: async (input: RevokeInput | JustifyInput | CompleteInput | CorrectInput | InvalidateInput) => {
      if (input.action === 'REVOKE_JUSTIFICATION') return revokeJustification(input.value, session!.csrfToken);
      if (input.action === 'JUSTIFY') return justifyAttendance(input.value, session!.csrfToken);
      if (input.action === 'COMPLETE') return completeAttendance(input.value, session!.csrfToken);
      if (input.action === 'CORRECT') return correctAttendance(input.value, session!.csrfToken);
      return invalidateAttendance(input.value, session!.csrfToken);
    },
    retry: false,
    onSuccess: async () => {
      setConflict(false); setFormError('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-attendance'] }), client.invalidateQueries({ queryKey: ['employee-attendance'] }),
        client.invalidateQueries({ queryKey: ['employee-history'] }), client.invalidateQueries({ queryKey: ['admin-dashboard'] }), client.invalidateQueries({ queryKey: ['admin-reports'] }),
        client.invalidateQueries({ queryKey: userAttendanceQueryKey }), client.invalidateQueries({ queryKey: ['users', 'attendance'] }),
      ]);
      onCompleted();
    },
    onError: async error => { if (error instanceof ApiClientError && error.status === 409 && error.response.code === 'ATTENDANCE_INTERVENTION_REVISION_CONFLICT') { setConflict(true); setConfirmOpen(false); setMovementId(''); await detailQuery.refetch(); } },
  });
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  const busy = mutation.isPending || detailQuery.isFetching;
  const selectedMovement = movements.find(item => item.id === movementId);
  const requireMovement = action === 'CORRECT' || ((action === 'JUSTIFY' || action === 'INVALIDATE') && scope === 'MOVEMENT');
  const revocableJustifications = detail?.incidents?.filter(incident => incident.status === 'JUSTIFIED' && incident.justificationId) ?? [];
  const canIntervene = Boolean(detail || isNotFound(detailQuery.error));
  const submit = () => {
    if (busy) return;
    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(workDate)) { setFormError('Selecciona un trabajador y una fecha laboral válida.'); return; }
    if (!canIntervene) return;
    if (!action) { setFormError('Selecciona el tipo de intervención.'); return; }
    if (!reason.trim() || reason.trim().length > 1000) { setFormError('El motivo es obligatorio y debe tener entre 1 y 1,000 caracteres.'); return; }
    if (action === 'REVOKE_JUSTIFICATION' && !movementId) { setFormError('Selecciona la justificación que se revocará.'); return; }
    if (requireMovement && !movementId) { setFormError('Selecciona el movimiento que se modificará.'); return; }
    if (action === 'CORRECT' && !changeType && !changeEffectiveAt && !changeReason) { setFormError('Indica al menos un valor reconocido para corregir.'); return; }
    if (action === 'COMPLETE' && !effectiveAt) { setFormError('Indica la fecha y hora del movimiento administrativo.'); return; }
    let value: RevokeInput | JustifyInput | CompleteInput | CorrectInput | InvalidateInput;
    if (action === 'REVOKE_JUSTIFICATION') value = { action, value: { employeeId, workDate, reason: reason.trim(), expectedRevision: revision, justificationId: movementId } };
    else if (action === 'JUSTIFY') value = { action, value: { employeeId, workDate, reason: reason.trim(), expectedRevision: revision, scope, ...(scope === 'MOVEMENT' ? { movementId } : {}) } };
    else if (action === 'COMPLETE') value = { action, value: { employeeId, workDate, reason: reason.trim(), expectedRevision: revision, scope, movements: [{ type: movementType as never, effectiveAt: isoFromLocal(effectiveAt)!, reason: movementReason.trim() || null }] } };
    else if (action === 'CORRECT') value = { action, value: { employeeId, workDate, reason: reason.trim(), expectedRevision: revision, movementId, changes: { ...(changeType ? { type: changeType as never } : {}), ...(changeEffectiveAt ? { effectiveAt: isoFromLocal(changeEffectiveAt) } : {}), ...(changeReason ? { reason: changeReason.trim() } : {}) } } };
    else value = { action, value: { employeeId, workDate, reason: reason.trim(), expectedRevision: revision, scope, ...(scope === 'MOVEMENT' ? { movementId } : {}) } };
    setFormError(''); setConfirmOpen(true);
    pendingIntervention.current = value;
  };
  const pendingIntervention = useRef<RevokeInput | JustifyInput | CompleteInput | CorrectInput | InvalidateInput | null>(null);
  const modalClass = 'create-user-modal edit-user-modal attendance-correction-modal';
  return <dialog ref={dialog} className={modalClass} aria-labelledby="attendance-correction-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="attendance-correction-title"><img src={manageAttendanceIcon} alt="" /><h2 id="attendance-correction-title">Gestionar asistencia</h2></div>
    {!canIntervene ? <><p className="attendance-correction-search-title">Buscar trabajador</p><p className="attendance-correction-description">Selecciona un trabajador y una fecha para consultar su jornada laboral</p></> : null}
    <div className="create-user-fields" aria-busy={busy}>
      {!canIntervene ? <><label className="create-user-field">Seleccionar trabajador<CustomSelect required value={employeeId} disabled={busy} onChange={value => { setEmployeeId(value); setMovementId(''); }} options={[{ value: '', label: 'Selecciona un trabajador' }, ...employees.map(employee => ({ value: employee.id, label: `${employee.fullName} · ${employee.employeeNumber}` }))]} /></label>
      <label className="create-user-field">Buscar fecha laboral<input type="date" required value={workDate} disabled={busy} onChange={event => { setWorkDate(event.target.value); setMovementId(''); }} /></label></> : null}
      {employeeId && workDate ? detailQuery.isPending ? <p role="status">Consultando jornada…</p> : detailQuery.isError && !isNotFound(detailQuery.error) ? <p role="alert">{errorMessage(detailQuery.error)} <button type="button" onClick={() => void detailQuery.refetch()}>Reintentar</button></p> : <>
        <p className="create-user-field-hint">{detail ? `Revisión efectiva actual: ${revision}. Los registros originales se conservan sin cambios.` : 'No hay historial para esta fecha. El backend determinará si la intervención es válida.'}</p>
        {detail ? <div className="attendance-correction-history"><section><h3>Registro original</h3>{detail.original?.movements.length ? <ul>{detail.original.movements.map(movement => <li key={movement.id}>{movementPresentation[movement.type].label} · {new Intl.DateTimeFormat('es-MX', { timeZone: timezoneQuery.data ?? 'UTC', dateStyle: 'short', timeStyle: 'short' }).format(new Date(movement.effectiveAt))}{movement.reason ? ` · ${movement.reason}` : ''}</li>)}</ul> : <p>Sin movimientos originales.</p>}<MealSummary meal={detail.original?.meal} timeZone={timezoneQuery.data ?? 'UTC'} title="Comida original" /></section><section><h3>Registro efectivo</h3>{detail.effective?.movements.length ? <ul>{detail.effective.movements.map(movement => <li key={movement.id} className={!movement.includedInEffective ? 'attendance-correction-invalid' : undefined}>{movement.origin === 'ADMINISTRATIVE' ? 'Administrativo · ' : ''}{movementPresentation[movement.type].label} · {new Intl.DateTimeFormat('es-MX', { timeZone: timezoneQuery.data ?? 'UTC', dateStyle: 'short', timeStyle: 'short' }).format(new Date(movement.effectiveAt))}{!movement.includedInEffective ? ' · Invalidado' : ''}{movement.justification ? ` · ${movement.justification}` : ''}</li>)}</ul> : <p>Sin movimientos efectivos.</p>}<MealSummary meal={detail.effective?.meal} timeZone={timezoneQuery.data ?? 'UTC'} title="Comida efectiva" /></section>{detail.interventions.length ? <section><h3>Intervenciones</h3><ul>{detail.interventions.map(item => <li key={item.id}><strong>{interventionLabels[item.action]}</strong> · {item.reason} · revisión {item.revision} · responsable {item.actorUserId}</li>)}</ul></section> : null}</div> : null}
        {detail?.effective?.status === 'OPEN' ? <p role="alert">La jornada está abierta y el backend no permite intervenirla todavía.</p> : null}
        <div className="attendance-correction-action-picker"><span className="attendance-correction-label">Tipo de intervención</span><div role="group" aria-label="Tipo de intervención">{([['JUSTIFY', 'Justificar', searchIcon], ['COMPLETE', 'Completar', entryIcon], ['CORRECT', 'Corregir', editIcon], ['INVALIDATE', 'Invalidar', invalidateIcon], ...(revocableJustifications.length ? [['REVOKE_JUSTIFICATION', 'Revocar', invalidateIcon] as const] : [])] as const).map(([value, label, icon]) => <button type="button" key={value} className={action === value ? 'is-selected' : ''} disabled={busy} onClick={() => { setAction(value); setMovementId(''); setFormError(''); }}><img src={icon} alt="" />{label}</button>)}</div></div>
        {action === 'REVOKE_JUSTIFICATION' ? <label className="create-user-field">Justificación<CustomSelect required value={movementId} disabled={busy} onChange={setMovementId} options={[{ value: '', label: 'Selecciona una justificación' }, ...revocableJustifications.map(incident => ({ value: incident.justificationId!, label: incident.type }))]} /></label> : null}
        {(action === 'JUSTIFY' || action === 'INVALIDATE' || action === 'COMPLETE') ? <label className="create-user-field">Alcance<CustomSelect value={scope} disabled={busy} onChange={value => { setScope(value as Scope); setMovementId(''); }} options={[{ value: 'DAY', label: 'Jornada' }, { value: 'MOVEMENT', label: 'Movimiento' }]} /></label> : null}
        {requireMovement ? <label className="create-user-field">Movimiento<CustomSelect required value={movementId} disabled={busy || movements.length === 0} onChange={setMovementId} options={[{ value: '', label: 'Selecciona un movimiento' }, ...movements.map(movement => ({ value: movement.id, label: `${movementPresentation[movement.type].label} · ${new Intl.DateTimeFormat('es-MX', { timeZone: timezoneQuery.data ?? 'UTC', dateStyle: 'short', timeStyle: 'short' }).format(new Date(movement.effectiveAt))}` }))]} />{selectedMovement && !selectedMovement.includedInEffective ? <small>Este movimiento está invalidado en la proyección efectiva.</small> : null}</label> : null}
        {action === 'COMPLETE' ? <><label className="create-user-field">Tipo de movimiento<CustomSelect value={movementType} disabled={busy} onChange={setMovementType} options={attendanceMovementTypeSchema.options.map(type => ({ value: type, label: movementPresentation[type].label }))} /></label><label className="create-user-field">Fecha y hora efectiva<input type="datetime-local" required value={effectiveAt} disabled={busy} onChange={event => setEffectiveAt(event.target.value)} /></label><label className="create-user-field">Motivo del movimiento (opcional)<input maxLength={500} value={movementReason} disabled={busy} onChange={event => setMovementReason(event.target.value)} /></label></> : null}
        {action === 'CORRECT' ? <><label className="create-user-field">Nuevo tipo (opcional)<CustomSelect value={changeType} disabled={busy} onChange={setChangeType} options={[{ value: '', label: 'Sin cambio' }, ...attendanceMovementTypeSchema.options.map(type => ({ value: type, label: movementPresentation[type].label }))]} /></label><label className="create-user-field">Nueva fecha y hora (opcional)<input type="datetime-local" value={changeEffectiveAt} disabled={busy} onChange={event => setChangeEffectiveAt(event.target.value)} /></label><label className="create-user-field">Nuevo motivo (opcional)<input maxLength={500} value={changeReason} disabled={busy} onChange={event => setChangeReason(event.target.value)} /></label></> : null}
        <label className="create-user-field">Motivo de la intervención<textarea required maxLength={1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      </> : null}
      {conflict ? <p role="alert">El historial cambió mientras se editaba. Se recargó la información actual; revisa la revisión y vuelve a confirmar la intervención.</p> : null}
      {formError || mutation.isError ? <p className="create-user-error" role="alert">{formError || errorMessage(mutation.error)}</p> : null}
    </div>
    <div className="create-user-actions edit-user-actions"><button type="button" disabled={busy} onClick={onClose}>{canIntervene ? 'Regresar' : 'Cancelar'}</button><button type="button" disabled={busy || !employeeId || !workDate || detailQuery.isError && !isNotFound(detailQuery.error) || canIntervene && !action} onClick={submit}>{busy ? 'Consultando…' : canIntervene && action ? 'Confirmar intervención' : 'Siguiente'}</button></div>
    <ConfirmationModal open={confirmOpen} title="Confirmar intervención" message="Esta operación modificará la asistencia efectiva y quedará registrada como intervención administrativa." confirmLabel="Confirmar intervención" busy={mutation.isPending} onCancel={() => { setConfirmOpen(false); pendingIntervention.current = null; }} onConfirm={() => { const input = pendingIntervention.current; if (!input) return; setConfirmOpen(false); pendingIntervention.current = null; mutation.mutate(input); }} />
  </dialog>;
}
type RevokeInput = { action: 'REVOKE_JUSTIFICATION'; value: RevokeJustificationRequest };
type JustifyInput = { action: 'JUSTIFY'; value: JustifyAttendanceRequest };
type CompleteInput = { action: 'COMPLETE'; value: CompleteAttendanceRequest };
type CorrectInput = { action: 'CORRECT'; value: CorrectAttendanceRequest };
type InvalidateInput = { action: 'INVALIDATE'; value: InvalidateAttendanceRequest };
