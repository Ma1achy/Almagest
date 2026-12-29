/**
 * The camera origin as the shader's noise needs it: integer lattice cells
 * plus small remainders, computed in doubles (docs/nested-frames.md). The
 * march works on offsets from the origin; the noise address of a sample is
 * origin cell + (remainder + small offset), so it is the address of the
 * galaxy-frame point whatever the origin is. The lattice hash starts from a
 * sum linear in the cell (mod 2^32), so a cell travels as that one word.
 * Read by dust-field.wgsl (dust_anchor).
 */
import { GAMER_BANDS, GAMER_K, GAMER_OFFSETS, GAMER_ROTATIONS, gamerCellHash, gamerFrequencies } from './gamer';

type V = readonly [number, number, number];

/**
 * Rows (vec4) of dust-field.wgsl's dust_anchor:
 *   0       origin xyz, its cylindrical radius r0
 *   1       -, -, the origin's table coordinate u0, 225 / table radius
 *   2       r0 past the table's end, segment i0, u0 - i0, i0 + 1 - u0
 *   3..6    the backtrace table's 16 knots less the origin's angle, signed by the flow
 *   7..10   octave frequencies per scene unit, a band per row
 *   11      cos and sin of the origin's backtrace
 *   12..27  per octave: remainder xyz, hash of the cell (u32 bits)
 *   28..44  rows 11..27 again for the shear of the named clouds
 *   45..64  for the noise of cloud/galaxy-real (gamer.ts GAMER_LANES), whose octaves each have the shear of their own turnover:
 *           45..48 their ages, share of the largest eddies' strain; 49..56 cos and sin of the origin's backtrace at each octave's age, two octaves a
 *           row; 57..64 again for the named clouds. Its rows 12..27 and 29..44 are told from there.
 */
export const DUST_ANCHOR_FREQ = 7;
export const DUST_ANCHOR_TURN = DUST_ANCHOR_FREQ + GAMER_BANDS;
export const DUST_ANCHOR_OCTAVES = DUST_ANCHOR_TURN + 1;
export const DUST_ANCHOR_SET = 1 + GAMER_K;
export const DUST_ANCHOR_AGE = DUST_ANCHOR_TURN + 2 * DUST_ANCHOR_SET;
export const DUST_ANCHOR_TURNS = DUST_ANCHOR_AGE + GAMER_BANDS;
export const DUST_ANCHOR_ROWS = DUST_ANCHOR_TURNS + GAMER_K;
/** Shear of a named cloud's pattern over the disc's: clouds are younger than the eddies round them (vt-sample.wgsl VT_CLOUD_SHEAR) [assumed; 20 of 49 Myr when the disc's own was 2.4]. */
export const DUST_CLOUD_SHEAR = 0.4;

/** The backtrace table of a system: 16 angles in sqrt(r / maxR), and the flow's sign. */
export interface TurnTable { knots: ArrayLike<number>; winding: number; maxR: number }

/** Bits a float row carries unchanged: no NaN, infinity or denormal. */
const carries = (bits: number) => { const e = (bits >>> 23) & 255; return e > 0 && e < 255; };

/** `field` is the DustFieldParams uniform (32 floats). Without a table the backtrace is zero at the origin's radius (hosts anchored at the centre). */
export function dustAnchor(field: ArrayLike<number>, turns: TurnTable | null, origin: V): Float32Array {
  const out = new Float32Array(4 * DUST_ANCHOR_ROWS), bits = new Uint32Array(out.buffer);
  const top = field[0]!, ratio = field[1]!, shear = field[2]!, vertical = field[3]!;
  const r0 = Math.hypot(origin[0], origin[1]), sign = turns?.winding ?? 1;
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
  const lanes = field[31]! > 0, ages = gamerFrequencies(ratio).map(v => Math.max(v, 1) ** (-2 / 3)), frequency = gamerFrequencies(ratio).map(v => v / top);
  if (lanes) out.set(ages, 4 * DUST_ANCHOR_AGE);
  out.set(frequency, 4 * DUST_ANCHOR_FREQ);
  [1, DUST_CLOUD_SHEAR].forEach((part, set) => {
    const turn = sign * angle * shear * part, c = Math.cos(turn), s = Math.sin(turn), first = set * DUST_ANCHOR_SET;
    out.set([c, s], 4 * (DUST_ANCHOR_TURN + first));
    const turned = (c: number, s: number) => [c * origin[0] - s * origin[1], s * origin[0] + c * origin[1], origin[2] * vertical], whole = turned(c, s);
    frequency.forEach((f, k) => {
      let q = whole;
      if (lanes) { const c = Math.cos(turn * ages[k]!), s = Math.sin(turn * ages[k]!); out.set([c, s], 4 * (DUST_ANCHOR_TURNS + set * GAMER_K / 2) + 2 * k); q = turned(c, s); }
      const R = GAMER_ROTATIONS[k]!, o = GAMER_OFFSETS[k]!, b = 4 * (DUST_ANCHOR_OCTAVES + first + k);
      const x = [0, 1, 2].map(i => (R[3 * i]! * q[0]! + R[3 * i + 1]! * q[1]! + R[3 * i + 2]! * q[2]!) * f + 17 * o[i]! + 31 * field[8 + i]!);
      const cell = x.map(Math.floor);
      // A cell and its remainder split many ways: step back until the word is a normal float.
      let back = 0;
      while (!carries(gamerCellHash(cell[0]! - back, cell[1]!, cell[2]!))) back++;
      cell[0]! -= back;
      x.forEach((v, i) => { out[b + i] = v - cell[i]!; });
      bits[b + 3] = gamerCellHash(cell[0]!, cell[1]!, cell[2]!);
    });
  });
  return out;
}
