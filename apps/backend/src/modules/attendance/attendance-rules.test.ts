import { describe, expect, it } from 'vitest';

import { availableMovements, classifyCheckIn, classifyCheckOut, nextAttendanceState } from './attendance-rules.js';

describe('reglas del motor de asistencia', () => {
  it('aplica transiciones ordinarias y permite salida desde permiso', () => {
    expect(nextAttendanceState('OUTSIDE', 'CHECK_IN')).toBe('WORKING');
    expect(nextAttendanceState('WORKING', 'TEMPORARY_EXIT')).toBe('ON_PERMISSION');
    expect(nextAttendanceState('ON_PERMISSION', 'TEMPORARY_RETURN')).toBe('WORKING');
    expect(nextAttendanceState('ON_PERMISSION', 'CHECK_OUT')).toBe('OUTSIDE');
    expect(() => nextAttendanceState('OUTSIDE', 'CHECK_OUT')).toThrow();
    expect(availableMovements('WORKING', true)).toEqual(['TEMPORARY_EXIT', 'CHECK_OUT']);
  });

  it('clasifica entrada y salida con límites inclusivos', () => {
    const scheduled = new Date('2030-01-01T15:00:00.000Z');
    expect(classifyCheckIn(new Date('2030-01-01T15:10:00.000Z'), scheduled, 10)).toBe('ON_TIME');
    expect(classifyCheckIn(new Date('2030-01-01T15:10:00.001Z'), scheduled, 10)).toBe('LATE');
    expect(classifyCheckOut(new Date('2030-01-01T14:49:59.999Z'), scheduled, 10)).toBe('EARLY');
    expect(classifyCheckOut(new Date('2030-01-01T14:50:00.000Z'), scheduled, 10)).toBe('ON_TIME');
    expect(classifyCheckOut(new Date('2030-01-01T15:00:00.001Z'), scheduled, 10)).toBe('AFTER_SCHEDULE');
  });
});
