import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import type { AttendanceMovementType, PersonalState } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { createWebMovementAttempt, getPersonalAttendanceState, registerOwnMovement, type WebMovementAttempt } from '../../api/employeeAttendance';
import { EmployeeGeolocationError, getCurrentEmployeeLocation } from '../../api/employeeGeolocation';

const zoneErrorCodes = new Set(['OUTSIDE_AUTHORIZED_ZONE', 'ATTENDANCE_ZONE_MISMATCH']);

export function isEmployeeZoneError(error: unknown): boolean {
  return error instanceof ApiClientError && zoneErrorCodes.has(error.response.code);
}

export function employeeAttendanceError(error: unknown) {
  if (error instanceof EmployeeGeolocationError) return error.message;
  if (error instanceof ApiClientError) {
    const messages: Record<string, string> = {
      OUTSIDE_AUTHORIZED_ZONE: 'Tu ubicación está fuera de una zona autorizada.',
      ATTENDANCE_ZONE_MISMATCH: 'Tu ubicación ya no corresponde a la zona de esta jornada.',
      EMPLOYEE_ACCESS_INACTIVE: 'Tu vínculo laboral está inactivo y no permite registrar asistencia.',
      WORK_SCHEDULE_NOT_APPLICABLE: 'No hay un horario laboral aplicable para este momento.',
      ATTENDANCE_CUTOFF_REACHED: 'La jornada ya alcanzó su límite de cierre.',
      ATTENDANCE_CONFLICT: 'La jornada cambió. Actualiza tu estado antes de intentarlo de nuevo.',
      ATTENDANCE_CONFIGURATION_CONFLICT: 'La configuración laboral cambió. Actualiza tu estado antes de intentarlo de nuevo.',
      ATTENDANCE_CHRONOLOGY_CONFLICT: 'El movimiento no puede ser anterior al último movimiento aceptado.',
      IDEMPOTENCY_CONFLICT: 'La solicitud de asistencia no coincide con el intento original. No se reintentó automáticamente.',
      EMPLOYEE_NOT_ACTIVE: 'El trabajador no está activo para iniciar este movimiento.',
      ATTENDANCE_DAY_CLOSED: 'La jornada ya está cerrada.',
      MEAL_NOT_SCHEDULED: 'No hay un horario de comida aplicable.',
      MEAL_NOT_IN_PROGRESS: 'No hay una comida en curso.',
      MEAL_NOT_STARTED_YET: 'La comida todavía no puede finalizar.',
      MEAL_WINDOW_EXPIRED: 'El horario de comida ya terminó.',
      MEAL_ALREADY_REGISTERED: 'Ese movimiento de comida ya fue registrado.',
      EMPLOYEE_ACCOUNT_NOT_LINKED: 'Esta cuenta no está vinculada a un trabajador.',
      RATE_LIMITED: 'Espera un minuto antes de volver a intentar.',
    };
    return messages[error.response.code] ?? error.message;
  }
  return 'No fue posible registrar la asistencia. Revisa tu conexión e intenta nuevamente.';
}

export function usePersonalAttendanceState(enabled = true) {
  const { session } = useAuth();
  return useQuery<PersonalState>({
    queryKey: ['employee-attendance', session?.user.id],
    queryFn: getPersonalAttendanceState,
    enabled: enabled && Boolean(session), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  });
}

type MovementCommand = { type: AttendanceMovementType; reason?: string } | { attempt: WebMovementAttempt };

export function useRegisterEmployeeMovement() {
  const { session } = useAuth();
  const client = useQueryClient();
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: async (command: MovementCommand) => {
      const attempt = 'attempt' in command ? command.attempt : createWebMovementAttempt(command.type, await getCurrentEmployeeLocation(), command.reason);
      return registerOwnMovement(attempt, session!.csrfToken);
    },
    // Un movimiento no puede quedar pausado para reanudarse sin una nueva acción
    // explícita del trabajador después de recuperar la conexión.
    networkMode: 'always',
    retry: false,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['employee-attendance'] }),
        client.invalidateQueries({ queryKey: ['employee-overtime'] }),
        client.invalidateQueries({ queryKey: ['employee-day'] }),
        client.invalidateQueries({ queryKey: ['attendance'] }),
      ]);
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const mutate: typeof mutation.mutate = (command, options) => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate(command, options);
  };
  const prepareMovementAttempt = async (type: AttendanceMovementType, reason?: string) => createWebMovementAttempt(type, await getCurrentEmployeeLocation(), reason);
  return { ...mutation, mutate, prepareMovementAttempt };
}
