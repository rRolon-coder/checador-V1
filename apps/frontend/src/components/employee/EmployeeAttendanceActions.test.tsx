import type { AttendanceMovementType } from '@checador/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../api/client';
import { EmployeeGeolocationError } from '../../api/employeeGeolocation';
import { EmployeeAttendanceActions } from './EmployeeAttendanceActions';

beforeEach(() => cleanup());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderActions(availableMovements: AttendanceMovementType[], overrides: Partial<ComponentProps<typeof EmployeeAttendanceActions>> = {}) {
  const onMovement = vi.fn();
  render(<EmployeeAttendanceActions availableMovements={availableMovements} isPending={false} error={null} onMovement={onMovement} {...overrides} />);
  return onMovement;
}

it('muestra únicamente los movimientos entregados por el backend y conserva su orden visual', () => {
  renderActions(['CHECK_OUT', 'CHECK_IN']);
  expect(screen.getByRole('button', { name: 'Entrar en jornada' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finalizar jornada' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tomar almuerzo' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Finalizar jornada', 'Entrar en jornada']);
});

it('deshabilita las acciones durante una operación pendiente y anuncia el estado', () => {
  renderActions(['CHECK_IN'], { isPending: true });
  expect(screen.getByRole('button', { name: 'Registrando…' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Solicitando ubicación y confirmando el movimiento');
});

it('envía el movimiento seleccionado y no inventa un motivo', () => {
  const onMovement = renderActions(['CHECK_IN']);
  fireEvent.click(screen.getByRole('button', { name: 'Entrar en jornada' }));
  expect(onMovement).toHaveBeenCalledWith('CHECK_IN');
});

it('valida el motivo de una salida temporal antes de notificarla', () => {
  const onMovement = renderActions(['TEMPORARY_EXIT']);
  fireEvent.click(screen.getByRole('button', { name: 'Registrar salida temporal' }));
  const reason = screen.getByLabelText('Motivo');
  expect(reason).toHaveAttribute('maxlength', '500');
  expect(screen.getByRole('button', { name: 'Registrar salida' })).toBeDisabled();
  fireEvent.change(reason, { target: { value: '   ' } });
  expect(screen.getByRole('button', { name: 'Registrar salida' })).toBeDisabled();
  fireEvent.change(reason, { target: { value: '  Asunto personal  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));
  expect(onMovement).toHaveBeenCalledWith('TEMPORARY_EXIT', 'Asunto personal');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('cancela la salida temporal sin registrar y conserva el motivo si el backend rechaza el movimiento', async () => {
  const onMovement = vi.fn();
  const { rerender } = render(<EmployeeAttendanceActions availableMovements={['TEMPORARY_EXIT']} isPending={false} error={null} onMovement={onMovement} />);
  fireEvent.click(screen.getByRole('button', { name: 'Registrar salida temporal' }));
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Trámite personal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(onMovement).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Registrar salida temporal' }));
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Trámite personal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));
  expect(onMovement).toHaveBeenCalledWith('TEMPORARY_EXIT', 'Trámite personal');
  rerender(<EmployeeAttendanceActions availableMovements={['TEMPORARY_EXIT']} isPending={false} error={new ApiClientError(409, { requestId: 'test', code: 'ATTENDANCE_CONFLICT', message: 'conflicto' })} onMovement={onMovement} />);
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(screen.getByLabelText('Motivo')).toHaveValue('Trámite personal');
  expect(screen.queryByText(/registrado correctamente/i)).not.toBeInTheDocument();
});

it('muestra y envía regreso temporal y movimientos de comida sólo cuando el backend los habilita', () => {
  const onMovement = renderActions(['TEMPORARY_RETURN', 'MEAL_START', 'MEAL_END']);
  expect(screen.getByRole('button', { name: 'Finalizar salida temporal' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tomar almuerzo' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finalizar almuerzo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Registrar salida temporal' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Finalizar salida temporal' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tomar almuerzo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Finalizar almuerzo' }));

  expect(onMovement).toHaveBeenNthCalledWith(1, 'TEMPORARY_RETURN');
  expect(onMovement).toHaveBeenNthCalledWith(2, 'MEAL_START');
  expect(onMovement).toHaveBeenNthCalledWith(3, 'MEAL_END');
});

it('presenta los errores de ubicación y de negocio sin mostrar una confirmación falsa', () => {
  const { rerender } = render(<EmployeeAttendanceActions availableMovements={['CHECK_IN']} isPending={false} error={new EmployeeGeolocationError('PERMISSION_DENIED', 'Permite la ubicación para registrar asistencia.')} onMovement={vi.fn()} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Permite la ubicación para registrar asistencia.');
  expect(screen.queryByText(/registrado correctamente/i)).not.toBeInTheDocument();
  rerender(<EmployeeAttendanceActions availableMovements={['CHECK_IN']} isPending={false} error={new ApiClientError(409, { requestId: 'test', code: 'OUTSIDE_AUTHORIZED_ZONE', message: 'technical detail' })} onMovement={vi.fn()} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Tu ubicación está fuera de una zona autorizada.');
  expect(screen.getByRole('alert')).not.toHaveTextContent('technical detail');
});

it('muestra el éxito sólo cuando el movimiento fue confirmado', () => {
  renderActions(['CHECK_OUT'], { successMovement: 'CHECK_OUT' });
  expect(screen.getByRole('status')).toHaveTextContent('Salida definitiva registrado correctamente.');
});
