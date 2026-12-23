import { useEffect, useState } from 'react';
import type { AttendanceMovementType } from '@checador/contracts';
import { movementPresentation } from '../../presentation/attendance';
import { employeeAttendanceError } from './useEmployeeAttendance';
import './EmployeeAttendanceActions.css';

type EmployeeAttendanceActionsProps = {
  availableMovements: AttendanceMovementType[];
  overtimeAvailableMinutes?: number | undefined;
  isPending: boolean;
  error: unknown;
  successMovement?: AttendanceMovementType | undefined;
  onMovement: (type: AttendanceMovementType, reason?: string) => void;
};

export function EmployeeAttendanceActions({ availableMovements, overtimeAvailableMinutes, isPending, error, successMovement, onMovement }: EmployeeAttendanceActionsProps) {
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submittedReason, setSubmittedReason] = useState('');
  const temporaryExit = availableMovements.includes('TEMPORARY_EXIT');
  const order: AttendanceMovementType[] = ['OVERTIME_START', 'TEMPORARY_EXIT', 'MEAL_START', 'MEAL_END', 'TEMPORARY_RETURN', 'CHECK_OUT', 'CHECK_IN'];
  const orderedMovements = [...availableMovements].sort((left, right) => order.indexOf(left) - order.indexOf(right));
  const submitTemporaryExit = () => {
    const value = reason.trim();
    if (!value) return;
    setReasonOpen(false);
    setSubmittedReason(value);
    onMovement('TEMPORARY_EXIT', value);
  };
  useEffect(() => {
    if (successMovement === 'TEMPORARY_EXIT') {
      setReason('');
      setSubmittedReason('');
      return;
    }
    if (error && submittedReason) {
      setReason(submittedReason);
      setReasonOpen(true);
      setSubmittedReason('');
    }
  }, [error, submittedReason, successMovement]);
  const actionLabel = (type: AttendanceMovementType) => ({
    CHECK_IN: 'Entrar en jornada', CHECK_OUT: 'Finalizar jornada', TEMPORARY_EXIT: 'Registrar salida temporal',
    TEMPORARY_RETURN: 'Finalizar salida temporal', MEAL_START: 'Tomar almuerzo', MEAL_END: 'Finalizar almuerzo', OVERTIME_START: 'Realizar horas extras',
  } satisfies Record<AttendanceMovementType, string>)[type];
  const overtimeLabel = overtimeAvailableMinutes == null ? actionLabel('OVERTIME_START') : `Realizar horas extras (+${Math.floor(overtimeAvailableMinutes / 60)} h${overtimeAvailableMinutes % 60 ? ` ${overtimeAvailableMinutes % 60} min` : ''})`;
  return <section className="employee-attendance-actions" aria-labelledby="employee-attendance-actions-title" aria-busy={isPending}>
    <h2 id="employee-attendance-actions-title">Registro de asistencia</h2>
    {availableMovements.length ? <div className={`employee-attendance-action-list${availableMovements.length === 1 ? ' is-single' : ''}`}>{orderedMovements.map(type => <button key={type} type="button" className={`employee-attendance-action${type === 'TEMPORARY_EXIT' || type === 'TEMPORARY_RETURN' ? ' is-secondary' : ''}${type === 'MEAL_START' ? ' is-meal' : ''}${type === 'OVERTIME_START' ? ' is-overtime' : ''}`} disabled={isPending} onClick={() => type === 'TEMPORARY_EXIT' ? setReasonOpen(true) : onMovement(type)}><span>{isPending ? 'Registrando…' : type === 'OVERTIME_START' ? overtimeLabel : actionLabel(type)}</span></button>)}</div> : null}
    {isPending ? <p className="employee-availability" role="status">Solicitando ubicación y confirmando el movimiento…</p> : null}
    {error ? <p className="employee-error" role="alert">{employeeAttendanceError(error)}</p> : null}
    {successMovement ? <p className="employee-attendance-success" role="status">{movementPresentation[successMovement].label} registrado correctamente.</p> : null}
    {temporaryExit && reasonOpen ? <div className="employee-reason-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !isPending) { setReasonOpen(false); setReason(''); setSubmittedReason(''); } }}><section className="employee-reason-modal" role="dialog" aria-modal="true" aria-labelledby="employee-reason-title" aria-describedby="employee-reason-help"><h3 id="employee-reason-title">Motivo de salida temporal</h3><p id="employee-reason-help">Indica el motivo para continuar con el registro.</p><label htmlFor="employee-temporary-exit-reason">Motivo</label><textarea id="employee-temporary-exit-reason" value={reason} maxLength={500} autoFocus onChange={event => setReason(event.target.value)} /><div className="employee-reason-actions"><button type="button" disabled={isPending} onClick={() => { setReasonOpen(false); setReason(''); setSubmittedReason(''); }}>Cancelar</button><button type="button" disabled={isPending || reason.trim().length === 0} onClick={submitTemporaryExit}>Registrar salida</button></div></section></div> : null}
  </section>;
}
