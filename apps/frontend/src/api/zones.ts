import {
  zoneListResponseSchema, zoneHistoryResponseSchema, zoneVersionSchema,
  zoneSchema,
  createZoneRequestSchema, createZoneVersionRequestSchema,
  type CreateZoneVersionRequest,
} from '@checador/contracts';
import { apiRequest } from './client';

export const zoneKeys = {
  all: ['employee-management', 'zones'] as const,
  page: (page: number) => ['employee-management', 'zones', 'page', page] as const,
  detail: (id: string) => ['employee-management', 'zones', 'detail', id] as const,
  versions: (id: string) => ['employee-management', 'zones', 'versions', id] as const,
};

export async function getZonesPage(page: number, pageSize = 10) {
  return zoneListResponseSchema.parse(await apiRequest(`/api/zones?page=${page}&pageSize=${pageSize}`, { notifyAuthFailure: true }));
}
export async function getZone(id: string) {
  return zoneSchema.parse(await apiRequest(`/api/zones/${id}`, { notifyAuthFailure: true }));
}

export async function getZoneVersions(id: string) {
  return zoneHistoryResponseSchema.parse(await apiRequest(`/api/zones/${id}/versions`, { notifyAuthFailure: true }));
}

export async function saveZone(id: string | null, input: CreateZoneVersionRequest, csrfToken: string) {
  const body = id ? createZoneVersionRequestSchema.parse(input) : createZoneRequestSchema.parse(input);
  return zoneVersionSchema.parse(await apiRequest(id ? `/api/zones/${id}/versions` : '/api/zones', {
    method: 'POST', body, csrfToken, notifyAuthFailure: true,
  }));
}
export async function deactivateZone(id: string, csrfToken: string) {
  return zoneVersionSchema.parse(await apiRequest(`/api/zones/${id}/deactivate`, { method: 'POST', csrfToken, notifyAuthFailure: true }));
}
