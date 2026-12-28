import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';

type ArtFault = { kind: 'response'; url: string; status: number; message: string }
  | { kind: 'download' | 'decode'; url: string; message: string; cause: unknown };

async function resource<T>(url: string, decode: (response: Response) => Promise<T>): Promise<Result<T, ArtFault>> {
  const response = await attemptAsync(() => fetch(url), cause => ({ kind: 'download', url, message: 'Could not fetch ' + url, cause } as const));
  if (!response.ok) return response;
  const { status, ok } = response.value;
  if (!ok) return failed({ kind: 'response', status, url, message: 'Could not fetch ' + url + ' (' + status + ')' });
  return attemptAsync(() => decode(response.value), cause => ({ kind: 'decode', url, message: 'Could not read ' + url, cause } as const));
}

async function image(response: Response) {
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
    canvas.drawImage(bitmap, 0, 0);
    return canvas.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally { bitmap.close(); }
}

export async function drawings(at: string, pictures: string[], records: string[] = []) {
  const picturesHere = await Promise.all([
    ...pictures.map(name => resource(at + name + '.png', image)),
    ...records.map(name => resource(at + name + '.json', response => response.json())),
  ]);
  const images: ImageData[] = [], data = [];
  for (const part of picturesHere) {
    if (!part.ok) return part;
    if (images.length < pictures.length) images.push(part.value);
    else data.push(part.value);
  }
  return succeeded({ images, data });
}
