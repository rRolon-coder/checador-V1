import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { WorkforceSettingsInput } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { getCurrentSettings, getProgrammedSettings, getSettingsHistory, initializeSettings, saveWorkforceSettings, settingsKeys } from '../../api/settings';

export function settingsError(error: unknown) {
  if (error instanceof ApiClientError) {
    if (error.response.code === 'WEEKLY_ORDINARY_LIMIT_EXCEEDED') {
      const details = Array.isArray(error.response.details) ? error.response.details : [];
      const names = details.flatMap(item => item && typeof item === 'object' && 'name' in item && typeof item.name === 'string' ? [item.name] : []);
      return names.length
        ? `El límite semanal no puede aplicarse porque estos horarios lo exceden: ${names.join(', ')}. No se modificaron los horarios.`
        : `${error.message} No se modificaron los horarios.`;
    }
    return error.message;
  }
  return 'No fue posible confirmar la operación. Revisa la conexión y reintenta.';
}
export function useSettings() {
  const current = useQuery({ queryKey: settingsKeys.current, queryFn: getCurrentSettings, refetchOnMount: 'always' });
  const programmed = useQuery({ queryKey: settingsKeys.programmed, queryFn: getProgrammedSettings, refetchOnMount: 'always' });
  return { current, programmed };
}
export function useSettingsHistory(enabled: boolean) {
  return useQuery({ queryKey: settingsKeys.history, queryFn: getSettingsHistory, enabled, retry: false });
}
function useSettingsMutation<T, R>(mutationFn: (input: T, csrfToken: string) => Promise<R>) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({ mutationFn: (input: T) => mutationFn(input, session!.csrfToken), retry: false, onSettled: async () => {
    await Promise.all([client.invalidateQueries({ queryKey: settingsKeys.all }), client.invalidateQueries({ queryKey: ['employee-management', 'schedules'] }), client.invalidateQueries({ queryKey: ['employees'] }), client.invalidateQueries({ queryKey: ['users', 'attendance'] })]);
  } });
}
export function useInitializeSettings() {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({ mutationFn: () => initializeSettings(session!.csrfToken), retry: false, onSettled: async () => client.invalidateQueries({ queryKey: settingsKeys.all }) });
}
export function useSaveWorkforceSettings() { return useSettingsMutation<WorkforceSettingsInput, Awaited<ReturnType<typeof saveWorkforceSettings>>>(saveWorkforceSettings); }
