import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateZoneVersionRequest } from '@checador/contracts';
import { useAuth } from '../../auth/AuthContext';
import { ApiClientError } from '../../api/client';
import { getZone, getZoneVersions, getZonesPage, saveZone, deactivateZone, zoneKeys } from '../../api/zones';

export function zoneError(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'No fue posible confirmar la operación. Revisa la conexión y actualiza la consulta antes de reintentar.';
}
export function useZones(page: number) {
  return useQuery({ queryKey: zoneKeys.page(page), queryFn: () => getZonesPage(page), refetchOnMount: 'always' });
}
export function useZoneDetails(id: string | null) {
  const detail = useQuery({ queryKey: zoneKeys.detail(id ?? ''), queryFn: () => getZone(id!), enabled: id !== null, refetchOnMount: 'always' });
  const versions = useQuery({ queryKey: zoneKeys.versions(id ?? ''), queryFn: () => getZoneVersions(id!), enabled: id !== null, refetchOnMount: 'always' });
  return { detail, versions };
}
export function useSaveZone(id: string | null) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateZoneVersionRequest) => saveZone(id, input, session!.csrfToken),
    retry: false,
    onSettled: async () => Promise.all([
      client.invalidateQueries({ queryKey: zoneKeys.all }),
      client.invalidateQueries({ queryKey: ['employees', 'configuration-snapshot'] }),
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['users', 'attendance'] }),
    ]),
  });
}

export function useDeactivateZone(id: string) {
  const { session } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deactivateZone(id, session!.csrfToken),
    retry: false,
    onSettled: async () => Promise.all([
      client.invalidateQueries({ queryKey: zoneKeys.all }),
      client.invalidateQueries({ queryKey: zoneKeys.detail(id) }),
      client.invalidateQueries({ queryKey: zoneKeys.versions(id) }),
      client.invalidateQueries({ queryKey: ['employees'] }),
      client.invalidateQueries({ queryKey: ['employee-management', 'zones'] }),
      client.invalidateQueries({ queryKey: ['employees', 'configuration-snapshot'] }),
    ]),
  });
}
