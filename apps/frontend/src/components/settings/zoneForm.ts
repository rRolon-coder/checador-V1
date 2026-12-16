import { createZoneVersionRequestSchema, type CreateZoneVersionRequest } from '@checador/contracts';

export type ZoneDraft = { name: string; description: string; latitude: string; longitude: string; radiusMeters: string; enabled: boolean };

export function normalizeDecimal(value: string) {
  const trimmed = value.trim();
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(trimmed)) return trimmed;
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole, fraction] = unsigned.split('.');
  const normalized = fraction ? `${whole}.${fraction.replace(/0+$/, '')}`.replace(/\.$/, '') : whole;
  return normalized === '0' ? '0' : `${negative ? '-' : ''}${normalized}`;
}

type ZoneInitial = { name?: string; description?: string | null; latitude?: string; longitude?: string; radiusMeters?: string; enabled?: boolean };
export function zoneDraft(initial?: ZoneInitial): ZoneDraft {
  return { name: initial?.name ?? '', description: initial?.description ?? '', latitude: initial?.latitude ?? '', longitude: initial?.longitude ?? '', radiusMeters: initial?.radiusMeters ?? '', enabled: initial?.enabled ?? true };
}

export function validateZone(draft: ZoneDraft): { success: true; data: CreateZoneVersionRequest } | { success: false } {
  const input = {
    name: draft.name, description: draft.description.trim() ? draft.description : null,
    latitude: normalizeDecimal(draft.latitude), longitude: normalizeDecimal(draft.longitude),
    radiusMeters: normalizeDecimal(draft.radiusMeters), enabled: draft.enabled,
  };
  const result = createZoneVersionRequestSchema.safeParse(input);
  return result.success ? { success: true, data: result.data } : { success: false };
}
