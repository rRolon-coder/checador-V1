import { useState } from 'react';
import type { AttendanceMovementType } from '@checador/contracts';
import { movementPresentation } from '../../presentation/attendance';
import { employeeAttendanceError } from './useEmployeeAttendance';
import './EmployeeAttendanceActions.css';

type EmployeeAttendanceActionsProps = {
  availableMovements: AttendanceMovementType[];
  isPending: boolean;
  error: unknown;
  successMovement?: AttendanceMovementType;
  onMovement: (type: AttendanceMovementType, reason?: string) => void;
};

export function EmployeeAttendanceActions({ availableMovements, isPending, error, successMovement, onMovement }: EmployeeAttendanceActionsProps) {
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState('');
  const temporaryExit = availableMovements.includes('TEMPORARY_EXIT');
  const orderedMovements: AttendanceMovementType[] = availableMovements.includes('TEMPORARY_EXIT') && availableMovements.includes('MEAL_START')
    ? ['TEMPORARY_EXIT', 'MEAL_START', ...availableMovements.filter(type => type !== 'TEMPORARY_EXIT' && type !== 'MEAL_START')]
    : availableMovements;
  const submitTemporaryExit = () => {
    const value = reason.trim();
    if (!value) return;
    setReasonOpen(false);
    setReason('');
    onMovement('TEMPORARY_EXIT', value);
  };
  const actionLabel = (type: AttendanceMovementType) => ({
    CHECK_IN: 'Entrar en jornada', CHECK_OUT: 'Salir de jornada', TEMPORARY_EXIT: 'Registrar salida temporal',
    TEMPORARY_RETURN: 'Regreso de salida temporal', MEAL_START: 'Tomar almuerzo', MEAL_END: 'Finalizar almuerzo',
  } satisfies Record<AttendanceMovementType, string>)[type];
  return <section className="employee-attendance-actions" aria-labelledby="employee-attendance-actions-title" aria-busy={isPending}>
    <h2 id="employee-attendance-actions-title">Registro de asistencia</h2>
    {availableMovements.length ? <div className={`employee-attendance-action-list${availableMovements.length === 1 ? ' is-single' : ''}`}>{orderedMovements.map(type => <button key={type} type="button" className={`employee-attendance-action${type === 'TEMPORARY_EXIT' ? ' is-secondary' : ''}${type === 'MEAL_START' ? ' is-meal' : ''}`} disabled={isPending} onClick={() => type === 'TEMPORARY_EXIT' ? setReasonOpen(true) : onMovement(type)}>{type !== 'CHECK_IN' && type !== 'TEMPORARY_EXIT' && type !== 'MEAL_START' && type !== 'MEAL_END' ? <span className="employee-attendance-action-icon"><img src={movementPresentation[type].icon} alt="" /></span> : null}<span>{isPending ? 'Registrando…' : actionLabel(type)}</span></button>)}</div> : <p className="employee-availability">No hay acciones disponibles para este momento.</p>}
    {isPending ? <p className="employee-availability" role="status">Solicitando ubicación y confirmando el movimiento…</p> : null}
    {error ? <p className="employee-error" role="alert">{employeeAttendanceError(error)}</p> : null}
    {successMovement ? <p className="employee-attendance-success" role="status">{movementPresentation[successMovement].label} registrado correctamente.</p> : null}
    {temporaryExit && reasonOpen ? <div className="employee-reason-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !isPending) setReasonOpen(false); }}><section className="employee-reason-modal" role="dialog" aria-modal="true" aria-labelledby="employee-reason-title" aria-describedby="employee-reason-help"><h3 id="employee-reason-title">Motivo de salida temporal</h3><p id="employee-reason-help">Indica el motivo para continuar con el registro.</p><label htmlFor="employee-temporary-exit-reason">Motivo</label><textarea id="employee-temporary-exit-reason" value={reason} maxLength={500} autoFocus onChange={event => setReason(event.target.value)} /><div className="employee-reason-actions"><button type="button" disabled={isPending} onClick={() => { setReasonOpen(false); setReason(''); }}>Cancelar</button><button type="button" disabled={isPending || reason.trim().length === 0} onClick={submitTemporaryExit}>Registrar salida</button></div></section></div> : null}
  </section>;
}
