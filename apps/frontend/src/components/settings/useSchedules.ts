import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CreateScheduleVersionRequest } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { getSchedulesPage, getSchedule, getScheduleVersions, getScheduleAssignedEmployees, saveSchedule, deactivateSchedule, scheduleKeys } from '../../api/schedules';

export function scheduleError(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'No fue posible confirmar la operación. Revisa la conexión y actualiza la consulta antes de reintentar.';
}
export function useSchedules(page: number) {
  return useQuery({ queryKey: scheduleKeys.page(page), queryFn: () => getSchedulesPage(page), refetchOnMount: 'always' });
}
export function useScheduleDetails(id: string | null, employeesOpen = false, employeesPage = 1) {
  const detail = useQuery({ queryKey: scheduleKeys.detail(id ?? ''), queryFn: () => getSchedule(id!), enabled: id !== null, refetchOnWindowFocus: false, refetchOnMount: 'always' });
  const versions = useQuery({ queryKey: scheduleKeys.versions(id ?? ''), queryFn: () => getScheduleVersions(id!), enabled: id !== null, refetchOnWindowFocus: false, refetchOnMount: 'always' });
  const assigned = useQuery({ queryKey: [...scheduleKeys.assigned(id ?? ''), employeesPage], queryFn: () => getScheduleAssignedEmployees(id!, employeesPage), enabled: id !== null && employeesOpen, refetchOnWindowFocus: false });
  return { detail, versions, assigned };
}
export function useSaveSchedule(id: string | null) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateScheduleVersionRequest) => saveSchedule(id, input, session!.csrfToken),
    retry: false,
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: scheduleKeys.all }),
        client.invalidateQueries({ queryKey: ['employees'] }),
        client.invalidateQueries({ queryKey: ['users', 'attendance'] }),
      ]);
    },
  });
}

export function useDeactivateSchedule(id: string) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deactivateSchedule(id, session!.csrfToken),
    retry: false,
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: scheduleKeys.all }),
        client.invalidateQueries({ queryKey: scheduleKeys.detail(id) }),
        client.invalidateQueries({ queryKey: scheduleKeys.versions(id) }),
        client.invalidateQueries({ queryKey: scheduleKeys.assigned(id) }),
        client.invalidateQueries({ queryKey: ['employees'] }),
      ]);
    },
  });
}
