import type { FlatRows } from '../../debug-picture/rows';

import { LOOKS } from './looks';

// source: Hammersley (1960), as many places as there are looks, each axis even. OURS, taken thirteen by thirteen: MEASURED over edges at eight slants, 8 in a row from any place
// give their cover within .26 (.07 in the mean), all 32 within .044 (.019)
const APART = 13;
const mirrored = (place: number) => { let out = 0; for (let half = LOOKS / 2, rest = place; rest; half /= 2, rest >>= 1) if (rest & 1) out += half; return out; };

export function placeInPixel(turn: number): readonly [right: number, down: number] {
  const place = turn * APART % LOOKS;
  return [(place + 0.5) / LOOKS - 0.5, (mirrored(place) + 0.5) / LOOKS - 0.5];
}

// source: debug-picture/pass.wgsl View, the axes of the eye in one row
const RIGHT = 8, FOCAL = 11, DOWN = 12, BACK = 16;

export function lookAside({ floats, count, stride }: Pick<FlatRows, 'floats' | 'count' | 'stride'>, [right, down]: readonly [number, number]): Float32Array<ArrayBuffer> {
  const rows = new Float32Array(floats.subarray(0, count * stride));
  for (let row = 0; row < rows.length; row += stride) for (let k = 0; k < 3; k++) {
    rows[row + RIGHT + k]! += rows[row + BACK + k]! * right / rows[row + FOCAL]!;
    rows[row + DOWN + k]! += rows[row + BACK + k]! * down / rows[row + FOCAL]!;
  }
  return rows;
}
