import { cross, type Vector3 } from '../../../../core/math/vec';
import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirView } from '../../../../universe/systems/air/gives';
import { skyRgb } from '../../light/sky/bands';

export interface SkyCamera {
  width: number;
  height: number;
  forward: Vector3;
  right: Vector3;
  focalPx: number;
}

// source: planet-air View::dir, centres of pixels on the tangent plane.
export async function skyPicture(view: AirView, camera: SkyCamera, turn?: () => Promise<void>): Promise<Answer<Float32Array>> {
  const { width, height, focalPx, forward, right } = camera;
  if (!(Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 && focalPx > 0 && Number.isFinite(focalPx)))
    return failed({ kind: 'outside-law', law: 'sky picture', says: 'Give a positive image size and focal length in pixels.' });
  const storage = attempt(() => ({ output: new Float32Array(width * height * 3), row: new Float32Array(width * 3) }),
    why => ({ kind: 'outside-law' as const, law: 'sky picture', says: 'Choose a smaller frame. ' + String(why) }));
  if (!storage.ok) return storage;
  const up = cross(right, forward), { output, row } = storage.value;
  for (let y = 0; y < height; y++) {
    if (turn) await turn();
    const rise = (height / 2 - y - 0.5) / focalPx;
    for (let x = 0; x < width; x++) {
      const across = (x + 0.5 - width / 2) / focalPx;
      for (let c = 0; c < 3; c++) row[x * 3 + c] = forward[c]! + right[c]! * across + up[c]! * rise;
    }
    const sample = view.rays(row, 1 / focalPx);
    if (!sample.ok) return sample;
    const values = sample.value.radianceWm2SrUm;
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
      let value = 0;
      for (let b = 0; b < skyRgb.length; b++) value += values[4 * x + b]! * skyRgb[b]![c]!;
      output[3 * (y * width + x) + c] = value;
    }
  }
  return succeeded(output);
}
