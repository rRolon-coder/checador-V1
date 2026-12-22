import { describe, expect, it } from 'vitest';
import { getRoleHomePath } from './roleHome';

describe('getRoleHomePath', () => {
  it('prioriza el inicio administrativo para una cuenta ADMIN + EMPLOYEE', () => {
    expect(getRoleHomePath(['ADMIN', 'EMPLOYEE'])).toBe('/');
  });

  it('dirige AUDITOR a su panel', () => {
    expect(getRoleHomePath(['AUDITOR'])).toBe('/auditor');
  });

  it('dirige EMPLOYEE a su vista propia', () => {
    expect(getRoleHomePath(['EMPLOYEE'])).toBe('/employee');
  });

  it('conserva el inicio como fallback para una lista vacía', () => {
    expect(getRoleHomePath([])).toBe('/');
  });
});
