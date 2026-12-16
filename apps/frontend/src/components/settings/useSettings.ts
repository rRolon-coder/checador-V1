import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { WorkforceSettingsInput, WhatsappSettingsInput } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { getCurrentSettings, getProgrammedSettings, getSettingsHistory, initializeSettings, saveWhatsappSettings, saveWorkforceSettings, settingsKeys } from '../../api/settings';

export function settingsError(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'No fue posible confirmar la operación. Revisa la conexión y reintenta.';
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
    await Promise.all([client.invalidateQueries({ queryKey: settingsKeys.all }), client.invalidateQueries({ queryKey: ['employees'] }), client.invalidateQueries({ queryKey: ['users', 'attendance'] })]);
  } });
}
export function useInitializeSettings() {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({ mutationFn: () => initializeSettings(session!.csrfToken), retry: false, onSettled: async () => client.invalidateQueries({ queryKey: settingsKeys.all }) });
}
export function useSaveWorkforceSettings() { return useSettingsMutation<WorkforceSettingsInput, Awaited<ReturnType<typeof saveWorkforceSettings>>>(saveWorkforceSettings); }
export function useSaveWhatsappSettings() { return useSettingsMutation<WhatsappSettingsInput, Awaited<ReturnType<typeof saveWhatsappSettings>>>(saveWhatsappSettings); }
