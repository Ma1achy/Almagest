import * as det from '../../../../../core/math/det';
import { GAMER_BANDS, GAMER_K, GAMER_OFFSETS, GAMER_ROTATIONS, gamerCellHash, gamerFrequencies } from './gamer';

type V = readonly [number, number, number];

// source: dust_anchor layout in dust-field.wgsl, octave frequencies start at row 7.
export const DUST_ANCHOR_FREQ = 7;
export const DUST_ANCHOR_TURN = DUST_ANCHOR_FREQ + GAMER_BANDS;
export const DUST_ANCHOR_OCTAVES = DUST_ANCHOR_TURN + 1;
export const DUST_ANCHOR_SET = 1 + GAMER_K;
export const DUST_ANCHOR_ROWS = DUST_ANCHOR_TURN + 2 * DUST_ANCHOR_SET;
// source: ESTIMATE, 20 of 49 Myr when disc was 2.4
export const DUST_CLOUD_SHEAR = 0.4;

export interface TurnTable { knots: ArrayLike<number>; winding: number; maxR: number }

const carries = (bits: number) => { const e = (bits >>> 23) & 255; return e > 0 && e < 255; };

export function dustAnchor(field: ArrayLike<number>, turns: TurnTable | null, origin: V): Float32Array {
  const out = new Float32Array(4 * DUST_ANCHOR_ROWS), bits = new Uint32Array(out.buffer);
  const top = field[0]!, ratio = field[1]!, shear = field[2]!, vertical = field[3]!;
  const r0 = det.hypot(origin[0], origin[1]), sign = turns?.winding ?? 1;
  let angle = 0, u0 = 0, i0 = 0, past = 0, rate = 0;
  if (turns) {
    const R = Math.max(turns.maxR, 1e-6), a = turns.knots;
    rate = 225 / R;
    u0 = Math.min(15, Math.sqrt(rate * r0));
    i0 = Math.min(14, Math.floor(u0));
    past = Math.max(0, r0 - R);
    angle = a[i0]! + (a[i0 + 1]! - a[i0]!) * (u0 - i0);
    for (let k = 0; k < 16; k++) out[12 + k] = sign * (a[k]! - angle);
  }
  out.set([...origin, r0, 0, 0, u0, rate, past, i0, u0 - i0, i0 + 1 - u0]);
  const frequency = gamerFrequencies(ratio).map(v => v / top);
  out.set(frequency, 4 * DUST_ANCHOR_FREQ);
  [1, DUST_CLOUD_SHEAR].forEach((part, set) => {
    const turn = sign * angle * shear * part, c = det.cos(turn), s = det.sin(turn), first = set * DUST_ANCHOR_SET;
    out.set([c, s], 4 * (DUST_ANCHOR_TURN + first));
    const q = [c * origin[0] - s * origin[1], s * origin[0] + c * origin[1], origin[2] * vertical];
    frequency.forEach((f, k) => {
      const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!, b = 4 * (DUST_ANCHOR_OCTAVES + first + k);
      const x = [0, 1, 2].map(i => (R[3 * i]! * q[0]! + R[3 * i + 1]! * q[1]! + R[3 * i + 2]! * q[2]!) * f + 17 * o[i]! + 31 * field[8 + i]!);
      const cell = x.map(Math.floor);
      let back = 0;
      while (!carries(gamerCellHash(cell[0]! - back, cell[1]!, cell[2]!))) back++;
      cell[0]! -= back;
      x.forEach((v, i) => { out[b + i] = v - cell[i]!; });
      bits[b + 3] = gamerCellHash(cell[0]!, cell[1]!, cell[2]!);
    });
  });
  return out;
}
