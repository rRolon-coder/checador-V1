import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob, loadLogoPng } from './reportAssets';

const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

describe('recursos de exportación', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (originalCreateObjectUrl) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectUrl);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevokeObjectUrl) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectUrl);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('rechaza blobs vacíos sin crear una descarga', () => {
    const createObjectUrl = vi.fn(() => 'blob:empty');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
    expect(() => downloadBlob(new Blob([]), 'reporte.pdf')).toThrow('El archivo generado está vacío');
    expect(createObjectUrl).not.toHaveBeenCalled();
  });

  it('crea y limpia la URL temporal de una descarga', () => {
    const createObjectUrl = vi.fn(() => 'blob:report');
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectUrl });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    downloadBlob(new Blob(['contenido'], { type: 'application/pdf' }), 'ON_TIME_Reporte.pdf');
    expect(createObjectUrl).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a')).toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:report');
  });

  it('detiene la preparación del logo cuando fetch responde con error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, text: vi.fn() }));
    await expect(loadLogoPng()).rejects.toThrow('No fue posible cargar el logotipo institucional');
  });
});
