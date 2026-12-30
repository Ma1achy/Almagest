import type { Mat2 } from '../../lines/camera';
import { INSTANCE_WORDS } from './project-kernel';

const f = Math.fround;

export function writeBlobInstance(
  outF: Float32Array, outU: Uint32Array, index: number,
  x: number, y: number, tile: number, alpha: number,
  m: Mat2, c: number, s: number, sx: number, sy: number,
): void {
  const r0 = f(f(m[0] * c) + f(m[2] * s));
  const r1 = f(f(m[1] * c) + f(m[3] * s));
  const r2 = f(f(m[2] * c) - f(m[0] * s));
  const r3 = f(f(m[3] * c) - f(m[1] * s));
  const offset = index * INSTANCE_WORDS;
  outF[offset] = x;
  outF[offset + 1] = y;
  outU[offset + 2] = tile;
  outF[offset + 3] = alpha;
  outF[offset + 4] = f(r0 * sx);
  outF[offset + 5] = f(r1 * sx);
  outF[offset + 6] = f(r2 * sy);
  outF[offset + 7] = f(r3 * sy);
}
