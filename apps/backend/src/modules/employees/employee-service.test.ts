import { describe,expect,it } from 'vitest';
import { normalizeEmployeePhone } from './employee-service.js';

describe('employee phones',()=>{
  it('normalizes Mexican national numbers to E.164',()=>expect(normalizeEmployeePhone('55 1234 5678')).toBe('+525512345678'));
  it('normalizes the legacy 521 identifier emitted by Meta for Mexican numbers',()=>expect(normalizeEmployeePhone('+5215512345678')).toBe('+525512345678'));
  it('preserves valid international E.164 numbers',()=>expect(normalizeEmployeePhone('+1 202 555 0123')).toBe('+12025550123'));
  it('rejects invalid numbers',()=>expect(()=>normalizeEmployeePhone('123')).toThrow());
});
