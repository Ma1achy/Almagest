import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { Sight } from '../../picture/projection';
import { METER_GROUP_PX } from '../../picture/work-bounds';
import { cutToPass, packed, type Piece, type Strip } from '../../things/hits/strips';

// source: ESTIMATE until the chip tells it: a wet pixel took 6 us on an M3 for 1,900 loads of rows, and a look of the surf has some 60 loads and samples, so this many are about 40 ms
export const LOOKS_PER_PASS = 262_144;
const CELL_PX = 16, ROWS = METER_GROUP_PX, MARGIN_PX = 2;
// source: OURS, water without a surf is found by some sixteen readings of its waves, which weigh as much as this many looks, and the even sea by none
export const openLooks = () => 8, evenLooks = () => 1;
// source: MEASURED, 246 views by lot of a surf of 1.1 to 3.6 m, tiles of 32 x 32: nine in ten take no more than 39 looks a pixel where rays run level with the water, 25 at a rise of 0.04, 15 at 0.16 and 13 at 0.32; a few take 100 to 240 at any rise, which this does not foresee
export const surfLooks = (rise: number) => 13 + 27 / (1 + rise / 0.04);

export interface WaterCorners { readonly floats: Float32Array; readonly frames: Uint32Array; readonly stride: number; readonly count: number }
export interface Wet { readonly across: number; readonly looks: Float32Array }
interface Size { readonly width: number; readonly height: number; readonly focalPx: number }

function inFront(corners: readonly Vector3[], nearest: number): Vector3[] {
  return corners.flatMap((a, i) => {
    const b = corners[(i + 1) % corners.length]!, kept = a[2] > nearest ? [a] : [];
    return (a[2] > nearest) === (b[2] > nearest) ? kept : [...kept, add(a, scale(sub(b, a), (nearest - a[2]) / (b[2] - a[2])))];
  });
}

// source: OURS, the cells of the picture that a triangle of the water can touch, each with the looks that a pixel of it is expected to take; where no triangle comes there is no water to be found
export function wetCells({ floats, frames, stride, count }: WaterCorners, frame: number, { camera, eye }: Pick<Sight, 'camera' | 'eye'>, { width, height, focalPx }: Size, looksAt: (rise: number) => number): Wet {
  const across = Math.ceil(width / CELL_PX), bands = Math.ceil(height / ROWS), looks = new Float32Array(across * bands);
  for (let t = 0; t + 2 < count; t += 3) {
    if (frames[t * stride + 7] !== frame) continue;
    const [a, b, c] = [0, 1, 2].map(k => { const at = (t + k) * stride; return camera([0, 1, 2].map(i => floats[at + i]! - eye[i]! + floats[at + 4 + i]!) as Vector3); }) as [Vector3, Vector3, Vector3];
    const up = cross(sub(b, a), sub(c, a));
    // source: lay.ts, a place that no tile has keeps triangles without a width, which draw nothing
    if (!(len(up) > 0)) continue;
    const face = unit(up), seen = inFront([a, b, c], 1e-7 * Math.max(len(a), len(b), len(c)));
    if (seen.length < 3) continue;
    const at = seen.map(([x, y, z]) => [x / z * focalPx + width / 2, y / z * focalPx + height / 2] as const), ys = at.map(([, y]) => y);
    const last = Math.min(bands - 1, Math.floor((Math.max(...ys) + MARGIN_PX) / ROWS));
    for (let band = Math.max(0, Math.floor((Math.min(...ys) - MARGIN_PX) / ROWS)); band <= last; band++) {
      const top = band * ROWS - MARGIN_PX, foot = (band + 1) * ROWS + MARGIN_PX;
      let left = Infinity, right = -Infinity;
      at.forEach((p, i) => {
        const q = at[(i + 1) % at.length]!;
        for (const y of [p[1], top, foot]) {
          if (y < top || y > foot || y < Math.min(p[1], q[1]) || y > Math.max(p[1], q[1])) continue;
          const x = y === p[1] ? p[0] : p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]);
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
      });
      const from = Math.max(0, Math.floor((left - MARGIN_PX) / CELL_PX)), to = Math.min(across - 1, Math.floor((right + MARGIN_PX) / CELL_PX));
      if (from > to) continue;
      // source: OURS, a ray is flattest to the water at the side of its band that is nearer to the horizon
      const rises = [top, foot].flatMap(y => [from, to + 1].map(x => dot(face, unit([(x * CELL_PX - width / 2) / focalPx, (y - height / 2) / focalPx, 1]))));
      const rise = Math.min(...rises) < 0 && Math.max(...rises) > 0 ? 0 : Math.min(...rises.map(Math.abs)), much = looksAt(rise);
      for (let x = from; x <= to; x++) looks[band * across + x] = Math.max(looks[band * across + x]!, much);
    }
  }
  return { across, looks };
}

export const looksIn = ({ across, looks }: Wet, { rowStart, rowCount, left, wide }: Omit<Piece, 'share'>) => {
  let sum = 0;
  for (let x = Math.floor(left / CELL_PX), end = Math.min(across, Math.ceil((left + wide) / CELL_PX)); x < end; x++) sum += looks[Math.floor(rowStart / ROWS) * across + x]!;
  return sum * CELL_PX * rowCount;
};

// source: OURS, a ray goes on at first for half as many looks again as its piece is expected to take, and never for fewer than twenty, and waits if it is not done then
const LEAST_STRETCH = 20, STRETCH_STEP = 5, OVER = 1.5;
export function stretchIn({ across, looks }: Wet, { rowStart, left, wide }: Strip) {
  const from = Math.floor(rowStart / ROWS) * across, wet = looks.subarray(from + Math.floor(left / CELL_PX), from + Math.min(across, Math.ceil((left + wide) / CELL_PX))).filter(much => much > 0);
  return Math.max(LEAST_STRETCH, STRETCH_STEP * Math.floor(OVER * wet.reduce((sum, much) => sum + much, 0) / Math.max(wet.length, 1) / STRETCH_STEP));
}

export function around(strips: readonly Strip[]): Strip {
  const rowStart = Math.min(...strips.map(strip => strip.rowStart)), left = Math.min(...strips.map(strip => strip.left));
  return { rowStart, rowCount: Math.max(...strips.map(strip => strip.rowStart + strip.rowCount)) - rowStart, left, wide: Math.max(...strips.map(strip => strip.left + strip.wide)) - left };
}

export function waterPasses(wet: Wet, width: number, height: number): Piece[][] {
  const { across, looks } = wet;
  return packed(Array.from({ length: Math.ceil(height / ROWS) }, (_, band) => {
    const row = [...looks.subarray(band * across, (band + 1) * across)].flatMap((much, x) => much > 0 ? [x] : []), from = row[0] ?? -1, to = row.at(-1) ?? -1;
    return from < 0 ? [] : cutToPass({ rowStart: band * ROWS, rowCount: Math.min(ROWS, height - band * ROWS), left: from * CELL_PX, wide: Math.min(width, (to + 1) * CELL_PX) - from * CELL_PX },
      piece => looksIn(wet, piece) / LOOKS_PER_PASS);
  }).flat());
}
