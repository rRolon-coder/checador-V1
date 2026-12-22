import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentEmployeeLocation } from './employeeGeolocation';

const originalSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const originalPositionError = Object.getOwnPropertyDescriptor(globalThis, 'GeolocationPositionError');

function installGeolocation() {
  const getCurrentPosition = vi.fn();
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  Object.defineProperty(globalThis, 'GeolocationPositionError', {
    configurable: true,
    value: { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 },
  });
  return getCurrentPosition;
}

function restoreProperty(target: object, property: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(target, property, descriptor);
  else delete (target as Record<string, unknown>)[property];
}

beforeEach(() => {
  installGeolocation();
});

afterEach(() => {
  restoreProperty(window, 'isSecureContext', originalSecureContext);
  restoreProperty(navigator, 'geolocation', originalGeolocation);
  restoreProperty(globalThis, 'GeolocationPositionError', originalPositionError);
  vi.restoreAllMocks();
});

describe('getCurrentEmployeeLocation', () => {
  it('obtiene una ubicación válida y usa opciones que exigen una lectura nueva', async () => {
    const getCurrentPosition = installGeolocation();
    getCurrentPosition.mockImplementationOnce((success: PositionCallback) => success({
      coords: { latitude: 19.4326, longitude: -99.1332, accuracy: 8 },
    } as GeolocationPosition));

    await expect(getCurrentEmployeeLocation()).resolves.toEqual({
      latitude: 19.4326, longitude: -99.1332, accuracyMeters: 8,
    });
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true, maximumAge: 0, timeout: 10000,
    });
  });

  it.each([
    ['NaN', Number.NaN, 19, 8],
    ['infinita', Number.POSITIVE_INFINITY, 19, 8],
    ['precisión cero', 19, -103, 0],
    ['precisión negativa', 19, -103, -1],
  ])('rechaza coordenadas o precisión %s', async (_label, latitude, longitude, accuracy) => {
    const getCurrentPosition = installGeolocation();
    getCurrentPosition.mockImplementationOnce((success: PositionCallback) => success({
      coords: { latitude, longitude, accuracy },
    } as GeolocationPosition));

    await expect(getCurrentEmployeeLocation()).rejects.toMatchObject({ code: 'INVALID_ACCURACY' });
  });

  it.each([
    ['PERMISSION_DENIED', 1, 'Permite la ubicación para registrar asistencia.'],
    ['POSITION_UNAVAILABLE', 2, 'No fue posible obtener la ubicación del dispositivo.'],
    ['TIMEOUT', 3, 'No se pudo obtener la ubicación a tiempo. Intenta nuevamente.'],
  ])('traduce el error de geolocalización %s sin exponer detalles técnicos', async (_label, code, message) => {
    const getCurrentPosition = installGeolocation();
    getCurrentPosition.mockImplementationOnce((_success: PositionCallback, failure: PositionErrorCallback) => failure({ code } as GeolocationPositionError));

    await expect(getCurrentEmployeeLocation()).rejects.toEqual(expect.objectContaining({
      name: 'Error', message, code: _label,
    }));
  });

  it('rechaza la ubicación cuando el contexto no es seguro o el navegador no la soporta', async () => {
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    await expect(getCurrentEmployeeLocation()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('rechaza la ubicación cuando el navegador no expone geolocation', async () => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
    await expect(getCurrentEmployeeLocation()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });

  it('solicita una lectura nueva para cada movimiento', async () => {
    const getCurrentPosition = installGeolocation();
    getCurrentPosition
      .mockImplementationOnce((success: PositionCallback) => success({ coords: { latitude: 19, longitude: -103, accuracy: 5 } } as GeolocationPosition))
      .mockImplementationOnce((success: PositionCallback) => success({ coords: { latitude: 20, longitude: -104, accuracy: 6 } } as GeolocationPosition));

    await expect(getCurrentEmployeeLocation()).resolves.toEqual({ latitude: 19, longitude: -103, accuracyMeters: 5 });
    await expect(getCurrentEmployeeLocation()).resolves.toEqual({ latitude: 20, longitude: -104, accuracyMeters: 6 });
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });
});
