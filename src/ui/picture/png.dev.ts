import { broken } from '../../core/result';
import { encodePng } from '../../names/picture/png';

export async function pngOf(rgba: ArrayLike<number>, width: number, height: number): Promise<Uint8Array> {
  const data = rgba instanceof Uint8ClampedArray ? rgba : Uint8ClampedArray.from(rgba);
  const encoded = await encodePng({ width, height, data }, [], false);
  return encoded.ok ? encoded.value : broken(encoded.error.message);
}

export function base64Of(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
