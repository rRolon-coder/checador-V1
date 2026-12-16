import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateZoneVersionRequest } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { getZoneVersions, getZonesPage, saveZone, zoneKeys } from '../../api/zones';

export function zoneError(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'No fue posible confirmar la operación. Revisa la conexión y actualiza la consulta antes de reintentar.';
}
export function useZones(page: number) {
  return useQuery({ queryKey: zoneKeys.page(page), queryFn: () => getZonesPage(page), refetchOnMount: 'always' });
}
export function useZoneDetails(id: string | null) {
  return useQuery({ queryKey: zoneKeys.versions(id ?? ''), queryFn: () => getZoneVersions(id!), enabled: id !== null, refetchOnMount: 'always' });
}
export function useSaveZone(id: string | null) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateZoneVersionRequest) => saveZone(id, input, session!.csrfToken),
    retry: false,
    onSettled: async () => Promise.all([
      client.invalidateQueries({ queryKey: zoneKeys.all }),
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['users', 'attendance'] }),
    ]),
  });
}
