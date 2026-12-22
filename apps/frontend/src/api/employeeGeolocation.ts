import type { WebMovement } from '@checador/contracts';

export type EmployeeGeolocationErrorCode = 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'INVALID_ACCURACY';

export class EmployeeGeolocationError extends Error {
  constructor(readonly code: EmployeeGeolocationErrorCode, message: string) { super(message); }
}

export function getCurrentEmployeeLocation(): Promise<WebMovement['location']> {
  const geolocation = 'geolocation' in navigator ? navigator.geolocation : undefined;
  if (!window.isSecureContext || !geolocation || typeof geolocation.getCurrentPosition !== 'function') return Promise.reject(new EmployeeGeolocationError('UNSUPPORTED', 'La ubicación requiere un navegador compatible y un contexto seguro (HTTPS).'));
  return new Promise((resolve, reject) => geolocation.getCurrentPosition(
    position => {
      const { latitude, longitude, accuracy } = position.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(accuracy) || accuracy <= 0) {
        reject(new EmployeeGeolocationError('INVALID_ACCURACY', 'El dispositivo devolvió una precisión de ubicación no válida.'));
        return;
      }
      resolve({ latitude, longitude, accuracyMeters: accuracy });
    },
    error => {
      const code = error.code === GeolocationPositionError.PERMISSION_DENIED ? 'PERMISSION_DENIED' : error.code === GeolocationPositionError.TIMEOUT ? 'TIMEOUT' : 'POSITION_UNAVAILABLE';
      const message = code === 'PERMISSION_DENIED' ? 'Permite la ubicación para registrar asistencia.' : code === 'TIMEOUT' ? 'No se pudo obtener la ubicación a tiempo. Intenta nuevamente.' : 'No fue posible obtener la ubicación del dispositivo.';
      reject(new EmployeeGeolocationError(code, message));
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
  ));
}
