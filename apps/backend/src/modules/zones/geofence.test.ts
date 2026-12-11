import { describe,expect,it } from 'vitest';
import { EARTH_RADIUS_METERS,haversineDistanceMeters,isInsideCircularZone } from './geofence.js';

describe('circular geofences',()=>{
  it('returns zero at the center',()=>expect(haversineDistanceMeters(19,-99,19,-99)).toBe(0));
  it('classifies inside and outside coordinates',()=>{
    expect(isInsideCircularZone(19,-99,19,-99,10)).toBe(true);
    expect(isInsideCircularZone(19.01,-99,19,-99,10)).toBe(false);
  });
  it('includes the mathematical radius boundary',()=>{
    const radius=100;const longitudeDegrees=(radius/EARTH_RADIUS_METERS)*180/Math.PI;
    expect(haversineDistanceMeters(0,0,0,longitudeDegrees)).toBeCloseTo(radius,8);
    expect(isInsideCircularZone(0,longitudeDegrees,0,0,radius)).toBe(true);
  });
  it('rejects non-finite coordinates and radii',()=>{
    expect(()=>haversineDistanceMeters(Number.NaN,0,0,0)).toThrow();
    expect(()=>isInsideCircularZone(0,0,0,0,0)).toThrow();
  });
});
