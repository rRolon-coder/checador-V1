export const EARTH_RADIUS_METERS = 6_371_008.8;

export function haversineDistanceMeters(lat1:number,lon1:number,lat2:number,lon2:number):number{
  for(const value of [lat1,lon1,lat2,lon2]) if(!Number.isFinite(value)) throw new Error('Coordinate must be finite');
  const radians=(degrees:number)=>degrees*Math.PI/180;
  const dLat=radians(lat2-lat1); const dLon=radians(lon2-lon1);
  const a=Math.sin(dLat/2)**2+Math.cos(radians(lat1))*Math.cos(radians(lat2))*Math.sin(dLon/2)**2;
  return EARTH_RADIUS_METERS*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}

export function isInsideCircularZone(latitude:number,longitude:number,centerLatitude:number,centerLongitude:number,radiusMeters:number):boolean{
  if(!Number.isFinite(radiusMeters)||radiusMeters<=0) throw new Error('Radius must be positive and finite');
  return haversineDistanceMeters(latitude,longitude,centerLatitude,centerLongitude)<=radiusMeters;
}
