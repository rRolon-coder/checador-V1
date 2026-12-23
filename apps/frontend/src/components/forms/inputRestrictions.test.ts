import { describe, expect, it } from 'vitest';
import { sanitizeDecimalCapture, sanitizeDigits, sanitizePhoneCapture, sanitizeUsernameCapture } from './inputRestrictions';

describe('inputRestrictions', () => {
  it('conserva el formato internacional del teléfono y elimina caracteres no permitidos', () => {
    expect(sanitizePhoneCapture('+52 (55) 1234-5678')).toBe('+525512345678');
    expect(sanitizePhoneCapture('55 1234-5678')).toBe('5512345678');
  });

  it('limita dígitos sin perder ceros iniciales', () => {
    expect(sanitizeDigits('00-123-45', 5)).toBe('00123');
    expect(sanitizeDigits('12a34')).toBe('1234');
  });

  it('normaliza nombres de usuario según los caracteres admitidos', () => {
    expect(sanitizeUsernameCapture('Usuario ÁBC+_Test')).toBe('usuariobc_test');
    expect(sanitizeUsernameCapture('a'.repeat(70))).toHaveLength(64);
  });

  it('conserva signo y parte decimal durante la captura', () => {
    expect(sanitizeDecimalCapture('-19.43abc')).toBe('-19.43');
    expect(sanitizeDecimalCapture('12abc.50')).toBe('12.50');
    expect(sanitizeDecimalCapture('-')).toBe('-');
  });
});
