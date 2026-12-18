export const SEARCH_CAPTURE_MAX_LENGTH = 100;

/** Keeps the international phone syntax accepted by the current contract. */
export function sanitizePhoneCapture(value: string): string {
  const filtered = value.replace(/[^0-9+]/g, '');
  const digits = filtered.replace(/\D/g, '').slice(0, filtered.startsWith('+52') ? 12 : 15);
  return filtered.startsWith('+') ? `+${digits}` : digits;
}

export function sanitizeDigits(value: string, maxLength?: number): string {
  const digits = value.replace(/\D/g, '');
  return maxLength === undefined ? digits : digits.slice(0, maxLength);
}

export function sanitizeUsernameCapture(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 64);
}

/** Allows intermediate values while typing, including negative coordinates. */
export function sanitizeDecimalCapture(value: string): string {
  const sign = value.startsWith('-') ? '-' : '';
  const unsigned = value.replace(/-/g, '').replace(/[^0-9.]/g, '');
  const [integer, ...fraction] = unsigned.split('.');
  return `${sign}${integer}${fraction.length ? `.${fraction.join('')}` : ''}`;
}
