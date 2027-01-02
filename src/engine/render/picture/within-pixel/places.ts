import type { FlatRows } from '../../debug-picture/rows';

import { LOOKS } from './looks';

// source: Hammersley (1960), as many places as there are looks, each axis even. OURS, their order, found by search: with steps all alike, 13 of 32 here before, an eye that turned by that much a picture looked at one place for ever. MEASURED over speeds up to a pixel a picture,
// eight in a row leave no gap over .57 of a pixel, and sixteen none over .44; before a standing eye eight in a row give an edge at any of eleven slants its cover within .24 (.06 in the mean)
const ORDER = [14, 24, 7, 1, 31, 26, 6, 22, 12, 19, 11, 4, 29, 20, 5, 17, 30, 8, 15, 9, 27, 10, 28, 2, 21, 18, 13, 3, 23, 16, 25, 0] as const;
const mirrored = (place: number) => { let out = 0; for (let half = LOOKS / 2, rest = place; rest; half /= 2, rest >>= 1) if (rest & 1) out += half; return out; };

export function placeInPixel(turn: number): readonly [right: number, down: number] {
  const place = ORDER[turn % LOOKS]!;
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
