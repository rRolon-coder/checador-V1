import logoUrl from '../assets/LogoPrincipal.svg';

export async function loadLogoPng(): Promise<string> {
  const response = await fetch(logoUrl);
  if (!response.ok) throw new Error('No fue posible cargar el logotipo institucional.');
  const svg = await response.text();
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('No fue posible preparar el logotipo institucional.'));
      image.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 454;
    canvas.height = 138;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No fue posible preparar el logotipo institucional.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  if (blob.size === 0) throw new Error('El archivo generado está vacío. No se inició la descarga.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
