/**
 * Face-on light of the disc's stars over 1 Gyr (x) and of 100 Myr to 1 Gyr (y): CPU twin of
 * stellar_disc_surface (stellar-field.wgsl) with the arms' own strength and the mottling that
 * stellar-source.wgsl bakes into the star map. Nothing here costs the march anything.
 *
 * Mottling: stars of 100 Myr to 1 Gyr were born in gas as patchy as today's, and their nests have
 * since spread along the disc's shear, so their light is the gas's plain noise, without its ridges and bends: no star keeps to a thread for that long. A spread of
 * .30 in ln is assumed for them and .07 for the old stars (which answer to the clouds' pull only).
 */
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { armState } from './gas/arm-state';
import { discStructure, structureAt } from './gas/disc-structure';

export const MOTTLE = { old: .07, middle: .3 } as const;
/** Strain of the mottling over the gas's: star clouds are rounder than lanes. Assumed. */
export const MOTTLE_TWIST = .5;
/** Star clouds are this much smaller than the gas's patches: single complexes, not whole spurs. Assumed. */
export const MOTTLE_FINE = 3;
/** Where in the noise the older births lie: another place of the same law. */
export const MOTTLE_OFFSET = [23.7, 41.3] as const;
const K = 1.5, MEAN = .367425;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Rows of the arms' strength, 64 to a scene unit like the pattern's, `n` arms each. */
export function armGains(ctx: GalaxyStructureContext, n = Math.min(8, Math.ceil(Math.max(0, ctx.params.arms)))): Float32Array {
  const out = new Float32Array(8 * 256);
  for (let i = 0; i < 256; i++) for (let a = 0; a < n; a++) out[8 * i + a] = armState(ctx, a, i / 64 * ctx.units.kpcPerUnit).gain;
  return out;
}

/** Rows of the star map's look: 64 to a scene unit, like the pattern's. */
const ROWS = 256;
/** What stands for one place: the arms' old and middle-aged light over the ring's mean, and the mottling. Before the ring is levelled. */
function reader(ctx: GalaxyStructureContext, pattern: Float32Array) {
  const gains = armGains(ctx), s0 = discStructure(ctx), k = ctx.units.kpcPerUnit;
  const s = { ...s0, twist: MOTTLE_TWIST * s0.twist, offset: [s0.offset[0] + MOTTLE_OFFSET[0], s0.offset[1] + MOTTLE_OFFSET[1]] as const, sun: 0, bend: 0 };
  const arms = pattern[8]!, count = Math.ceil(arms), m = Math.max(arms, 1), start = .12 + (pattern[2]! - .12) * pattern[12]!;
  return (r: number, angle: number, cell: number): [number, number] => {
    const u = Math.min(254.999, 64 * r), q = Math.floor(u), f = u - q, row = 20 + 12 * q; let ridge = 0;
    for (let a = 0; a < count; a++) {
      const t = pattern[row + a]! + f * (pattern[row + 12 + a]! - pattern[row + a]!), g = gains[8 * q + a]! + f * (gains[8 * (q + 1) + a]! - gains[8 * q + a]!);
      const d = (t - angle) / (2 * Math.PI) + .5, e = Math.min(Math.abs(d - Math.floor(d) - .5) * m, .5);
      ridge = Math.max(ridge, g * Math.exp(K * (Math.cos(2 * Math.PI * e) - 1)) * smooth(a, a + 1, arms));
    }
    const v = Math.min(Math.max(64 * r - .5, 0), 254.999), p = Math.floor(v), h = v - p, at = 20 + 12 * p + 10;
    const live = Math.min(1, arms) * smooth(.7 * start, start + .22, r), { shift: log } = structureAt(s, MOTTLE_FINE * Math.max(r * k, .05), angle, MOTTLE_FINE * cell);
    return [MOTTLE.old, MOTTLE.middle].map((spread, c) => {
      const depth = pattern[at + c]! + h * (pattern[at + 12 + c]! - pattern[at + c]!), sigma = spread * smooth(.15, .6, r);
      return Math.max(.1, 1 + (ridge / MEAN - 1) * depth * live) * Math.exp(sigma * log - .5 * sigma * sigma);
    }) as [number, number];
  };
}
/** Per row, one over the mean round the ring of what `reader` gives, for the old and the middle-aged stars: arms and mottling move light, they add none. */
function ringLevels(ctx: GalaxyStructureContext, pattern: Float32Array): Float32Array {
  const at = reader(ctx, pattern), out = new Float32Array(2 * ROWS), n = 96;
  for (let i = 0; i < ROWS; i++) {
    const r = Math.max(i, .5) / 64, sum = [0, 0];
    for (let j = 0; j < n; j++) at(r, 2 * Math.PI * (j + .5) / n, 0).forEach((v, c) => { sum[c]! += v; });
    out[2 * i] = n / sum[0]!; out[2 * i + 1] = n / sum[1]!;
  }
  return out;
}

/** One system's block of stellar-source.wgsl `look`: twist, offset, kpc per unit, then per row the arms' strength (8) and the ring's levels (2, padded to 4). */
export const LOOK_FLOATS = 4 + 12 * ROWS;
export function discLook(ctx?: GalaxyStructureContext, pattern?: Float32Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(LOOK_FLOATS).fill(1);
  if (!ctx || !pattern) { out.set([0, 0, 0, 1]); return out; }
  const s = discStructure(ctx), gains = armGains(ctx), levels = ringLevels(ctx, pattern);
  out.set([MOTTLE_TWIST * s.twist, ...s.offset, ctx.units.kpcPerUnit]);
  for (let i = 0; i < ROWS; i++) { out.set(gains.subarray(8 * i, 8 * i + 8), 4 + 12 * i); out.set(levels.subarray(2 * i, 2 * i + 2), 12 + 12 * i); }
  return out;
}

export function discSurface(ctx: GalaxyStructureContext, pattern: Float32Array, n: number, half: number): Float32Array {
  const out = new Float32Array(2 * n * n), at = reader(ctx, pattern), levels = ringLevels(ctx, pattern), cell = 2 * half / n * ctx.units.kpcPerUnit;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + .5) * 2 * half / n - half, y = (j + .5) * 2 * half / n - half, r = Math.hypot(x, y), look = at(r, Math.atan2(y, x), cell);
    const v = Math.min(Math.max(64 * r - .5, 0), 254.999), p = Math.floor(v), h = v - p, row = 20 + 12 * p + 8, u = Math.min(254.999, 64 * r), q = Math.floor(u);
    for (let c = 0; c < 2; c++) out[2 * (j * n + i) + c] = Math.exp(-r / .55) * (pattern[row + c]! + h * (pattern[row + 12 + c]! - pattern[row + c]!))
      * look[c]! * (levels[2 * q + c]! + (u - q) * (levels[2 * q + 2 + c]! - levels[2 * q + c]!));
  }
  return out;
}
