/**
 * The camera origin as the shader's noise and octree need it: integer
 * lattice cells plus small remainders, computed in doubles
 * (docs/nested-frames.md). The march works on offsets from the origin; the
 * noise address of a sample is anchor cell + (remainder + small offset), so
 * it is the address of the galaxy-frame point whatever the origin is.
 * Read by dust-field.wgsl (dust_anchor) and vt-sample.wgsl (vt_box_rel).
 */
import { GAMER_K, GAMER_OFFSETS, GAMER_ROTATIONS, gamerFrequencies } from './gamer';

type V = readonly [number, number, number];

/** dust-field.wgsl DUST_ANCHOR_*. Rows: 0 origin xyz, cylindrical radius; 1 cos and sin of the origin's
 * backtrace, its table coordinate u0, 15 - u0; 2 radius past the table's end, segment i0, u0 - i0, i0 + 1 - u0; 3..6 the
 * table's 16 knots less the origin's angle; then per octave cell xyz (biased) and frequency per scene
 * unit, remainder xyz. */
export const DUST_ANCHOR_OCTAVES = 7;
export const DUST_ANCHOR_ROWS = DUST_ANCHOR_OCTAVES + 2 * GAMER_K;
/** Integers travel in float rows. The bias keeps their bits off the NaN and denormal patterns. */
export const CELL_BIAS = 0x40000000;
const CELL_MAX = 0x1fffffff;

/** x = cell * edge + rest. Cells saturate; the remainder then carries the excess at f32 precision. */
export function splitCell(x: number, edge = 1): { cell: number; rest: number } {
  const cell = Math.min(CELL_MAX, Math.max(-CELL_MAX, Math.floor(x / edge)));
  return { cell, rest: x - cell * edge };
}

/** The backtrace table of a system: 16 angles in sqrt(r / maxR), and the flow's sign. */
export interface TurnTable { knots: ArrayLike<number>; winding: number; maxR: number }

/** `field` is the DustFieldParams uniform (32 floats). Without a table the backtrace is zero at the origin's radius (hosts anchored at the centre). */
export function dustAnchor(field: ArrayLike<number>, turns: TurnTable | null, origin: V): Float32Array {
  const out = new Float32Array(4 * DUST_ANCHOR_ROWS), bits = new Uint32Array(out.buffer);
  const top = field[0]!, ratio = field[1]!, shear = field[2]!, vertical = field[3]!;
  const r0 = Math.hypot(origin[0], origin[1]);
  let angle = 0, u0 = 0, i0 = 0, past = 0;
  if (turns) {
    const R = Math.max(turns.maxR, 1e-6), a = turns.knots;
    u0 = Math.min(15, 15 * Math.sqrt(r0 / R));
    i0 = Math.min(14, Math.floor(u0));
    past = Math.max(0, r0 - R);
    angle = a[i0]! + (a[i0 + 1]! - a[i0]!) * (u0 - i0);
    for (let k = 0; k < 16; k++) out[12 + k] = a[k]! - angle;
  }
  const theta = angle * (turns?.winding ?? 1) * shear, c = Math.cos(theta), s = Math.sin(theta);
  out.set([...origin, r0, c, s, u0, 15 - u0, past, i0, u0 - i0, i0 + 1 - u0]);
  const q = [c * origin[0] - s * origin[1], s * origin[0] + c * origin[1], origin[2] * vertical];
  gamerFrequencies(ratio).forEach((f, k) => {
    const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!, b = 4 * (DUST_ANCHOR_OCTAVES + 2 * k);
    for (let i = 0; i < 3; i++) {
      const x = (R[3 * i]! * q[0]! + R[3 * i + 1]! * q[1]! + R[3 * i + 2]! * q[2]!) * f / top + 17 * o[i]! + 31 * field[8 + i]!;
      const { cell, rest } = splitCell(x);
      bits[b + i] = cell + CELL_BIAS;
      out[b + 4 + i] = rest;
    }
    out[b + 3] = f / top;
  });
  return out;
}
