// source: structure in gas-maps.wgsl, meeting the 0.35 kpc top period of physics/dust/gamer.ts.
import * as det from '../../../../../../core/math/det';
import { hash } from './profile.twin';
import { unevenScale } from './uneven';
import { MILKY_WAY } from '../../../catalogue/milky-way';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../../universe/stream/names';
import { gamerNoise, gamerResolve } from '../../dust/gamer';
import type { GalaxyStructureContext } from '../../../subsystems/galaxy-field';

// source: Shear narrows periods by about 2.6 across the pattern to meet the turbulent field.
export const STRUCTURE_PERIODS = [8, 4, 2, 1, .5] as const;
/**
 * Mean strain of structure that forms round and is sheared for one epicycle:
 * half of q Omega (2 pi / kappa), which is pi / sqrt 2 in a flat rotation curve
 * (Toomre 1981 swing amplification; pitch about 24 degrees).
 */
export const STRUCTURE_TWIST = Math.PI / Math.SQRT2;
export const STRUCTURE_RMS = .2863;
/**
 * Amplitude per octave of the log density: a face-on column with power
 * k^-beta has octave rms k^(1 - beta / 2). beta 2.3 lies between the LMC
 * (2.18 +- 0.05) and M31 (2.46 +- 0.14), Koch+2020 arXiv:1912.09459.
 */
const LOG_FALL = det.pow2((1 - 2.3 / 2));
const logTotal = Math.sqrt(STRUCTURE_PERIODS.reduce((s, _, k) => s + det.pow(LOG_FALL, (2 * k)), 0));
const SHIFT_FALL = .7;
const shiftTotal = Math.sqrt(STRUCTURE_PERIODS.reduce((s, _, k) => s + det.pow(SHIFT_FALL, (2 * k)), 0));
export const LOG_GAIN = STRUCTURE_PERIODS.map((_, k) => det.pow(LOG_FALL, k) / (logTotal * STRUCTURE_RMS));
export const LOG_TOTAL = Math.sqrt(LOG_GAIN.reduce((s, g) => s + g * g, 0));
export const SHIFT_GAIN = STRUCTURE_PERIODS.map((_, k) => det.pow(SHIFT_FALL, k) / (shiftTotal * STRUCTURE_RMS));
export const LOG_SIGMA = { HI: .15, H2: .22 } as const;
const LOG_SIGMA_UNEVEN = { HI: .4, H2: .8 } as const;
export function logSigma(ctx: GalaxyStructureContext): { readonly HI: number; readonly H2: number } {
  const s = Math.min(1, unevenScale(ctx.params));
  return s ? { HI: LOG_SIGMA.HI + s * (LOG_SIGMA_UNEVEN.HI - LOG_SIGMA.HI), H2: LOG_SIGMA.H2 + s * (LOG_SIGMA_UNEVEN.H2 - LOG_SIGMA.H2) } : LOG_SIGMA;
}
export const gasStructure = {
  // source: ESTIMATE, lane clumping
  LANE_SIGMA: .65,
  // source: disc-structure.ts, assumed hole spacing and peak cloud contrast.
  HOLE_CELL: 1.5, COMPLEX_PEAK: 3,
} as const;
export const { LANE_SIGMA, HOLE_CELL, COMPLEX_PEAK } = gasStructure;

/**
 * Scatter of a Milky Way arm about its log spiral, 1 sigma normal to the
 * arm: 336 + 36 (R - 8.15) pc (Reid+2019 arXiv:1910.03357, from masers of
 * young massive stars). Taken as half thickness of the lane and half wander of its
 * centre, in variance: 240 pc each at the Sun (assumed).
 */
export const armScatter = (r: number) => Math.max(.04, .336 + .036 * (r - 8.15));
const ARM_CORE = Math.SQRT1_2;
export const laneWidth = (r: number) => ARM_CORE * armScatter(r);
export const wanderWidth = (r: number) => Math.sqrt(1 - (ARM_CORE * ARM_CORE)) * armScatter(r);

// source: cloud/galaxy-real disc-structure.ts STRUCTURE_BEND, ESTIMATE: streaming bends the pattern over a few kpc, or its long lanes run side by side like grooves
const BEND_PERIOD = 2.6, BEND_REACH = .75;

export interface DiscStructure { twist: number; offset: readonly [number, number]; sun: number; bend: number; hand: 1 | -1 }
export function discStructure(ctx: GalaxyStructureContext): DiscStructure {
  const seed = ctx.params.seed >>> 0;
  return { hand: ctx.hand, twist: -ctx.winding * STRUCTURE_TWIST,
    offset: [61 * randF32(seed, STREAM_PHOTO_DUST, 0, 62), 61 * randF32(seed, STREAM_PHOTO_DUST, 1, 62)],
    sun: (ctx.params.localBubble ?? 0) > 0 ? 1 : 0, bend: (ctx.params.localBubble ?? 0) > 0 ? 0 : Math.min(1, unevenScale(ctx.params)) };
}

// source: Named clouds 0.12–0.4 kpc from the Sun.
export const STRUCTURE_LOCAL = .3;

/** Atomic and molecular gas at the Sun over their ring's means: the ring's own atomic column, and 1.0 Msun/pc^2 of H2 (McKee+2015 arXiv:1509.05334) where the ring has 2.3. */
export const SUN_COLUMN = [1, .43] as const;

const RIDGE = { off: .15, mean: .2645, rms: .1896 } as const;
const ridge = (n: number) => (RIDGE.mean - Math.abs(n + RIDGE.off)) * (STRUCTURE_RMS / RIDGE.rms);

function bent({ bend, offset }: DiscStructure, r: number, x: number, y: number): readonly [number, number] {
  if (!bend) return [x, y];
  const u = x / BEND_PERIOD + offset[0], v = y / BEND_PERIOD + offset[1], reach = bend * BEND_REACH * step(.5, 3, r) / STRUCTURE_RMS;
  return [x + reach * gamerNoise(u, v, 60.5), y + reach * gamerNoise(u, v, 61.5)];
}

export function structureAt(s: DiscStructure, r: number, phi: number, cell: number, shifted = true, logged = true) {
  const angle = phi + s.twist * det.log(r), [x, y] = bent(s, r, r * det.cos(angle), s.hand * r * det.sin(angle));
  let shift = 0, log = 0, kept = 0;
  for (let k = 0; k < STRUCTURE_PERIODS.length; k++) {
    const period = STRUCTURE_PERIODS[k]!, w = gamerResolve(.5 * cell * det.hypot(1, STRUCTURE_TWIST) / period);
    if (!w) continue;
    const px = x / period + s.offset[0] + 17 * k, py = y / period + s.offset[1] + 29 * k;
    const within = step(.4, 1, r / period) * LOG_GAIN[k]!;
    kept += within * within;
    if (logged) log += w * within * ridge(gamerNoise(px, py, k + .5));
    if (shifted) shift += w * SHIFT_GAIN[k]! * gamerNoise(px, py, k + 16.5);
  }
  log *= LOG_TOTAL / Math.sqrt(kept || 1);
  const d2 = r * r + det.whole(MILKY_WAY.r0Kpc, 2) - 2 * r * MILKY_WAY.r0Kpc * det.cos(phi);
  const gate = 1 - s.sun * det.exp(-.5 * d2 / (STRUCTURE_LOCAL * STRUCTURE_LOCAL));
  return { shift: s.hand * gate * shift + 0, log: gate * log, gate };
}
export const patchGain = (sigma: number, log: number, gate: number) => det.exp(sigma * log - .5 * det.whole((sigma * gate), 2));

/**
 * Superbubble holes. Size counts fall as N(D) dD ~ D^-2.6 in the Milky Way
 * (Ehlerova & Palous 2013 arXiv:1301.4003) and D^-2.7 +- 0.6 in the SMC
 * (Staveley-Smith+1997; -2.8 +- 0.4 expected from the H II regions, Oey &
 * Clarke 1997), so each octave of size covers nearly the same share of the
 * disc. Shells cover 0.4 of the outer Milky Way's disc (lower limit, Ehlerova
 * & Palous 2005 astro-ph/0503443). The cover grows with the square root of
 * the star formation rate: more bubbles, in gas of higher pressure (assumed).
 */
export const HOLE_SIZES = [1, .5, .25] as const;
export const HOLE_FULL = Math.PI / 4 * (2 - .5) / (2 * Math.LN2) / (HOLE_CELL * HOLE_CELL);
const HOLE_COVER = .4;
export const HOLE_SUN = (1 - det.pow((1 - HOLE_COVER), (1 / HOLE_SIZES.length))) / HOLE_FULL;
// source: Solar molecular column divided by its depletion time, in solar masses per pc² per Gyr.
export const SFR_SUN = 2.8;
// source: ESTIMATE, LMC supergiant shells ~1 kpc
const HOLE_REACH = 6;
export const HOLE_TWIST = STRUCTURE_TWIST / 2;
export const HOLE_DEPTH = [.3, .85] as const;
const HOLE_THROUGH = 4 / HOLE_REACH;
export interface HoleSetting { share: number; reach: number }
export const holeSetting = (sfr: number, height: number): HoleSetting => ({ share: Math.min(.9, HOLE_SUN * Math.sqrt(sfr / SFR_SUN)), reach: HOLE_REACH * height });

const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Cloud complexes: few large, many small. The Milky Way's clouds follow
 * dN / dM ~ M^-1.6 (Rice+2016 arXiv:1602.02791, inner disc). At one surface
 * density M ~ D^2, so a halving of size takes 2^-0.8 of the mass and there are
 * 2.3 times as many. `COMPLEX_MASS` of a ring's gas is in them, at up to
 * 1 + `COMPLEX_PEAK` times the gas around, sheared longer the larger they are.
 * Those three choices are assumed.
 */
export const COMPLEX_SIZES = [1.6, .8, .4] as const;
const COMPLEX_MASS = .2;
const COMPLEX_FALL = det.pow2(-.8);
export const COMPLEX_TWIST = [1, .8, .6] as const;
const COMPLEX_FILL = .3;
export const COMPLEX_SHARE = COMPLEX_SIZES.map((_, k) =>
  COMPLEX_MASS / (1 - COMPLEX_MASS) * det.pow(COMPLEX_FALL, k) / COMPLEX_SIZES.reduce((s, _x, j) => s + det.pow(COMPLEX_FALL, j), 0) / (COMPLEX_PEAK * COMPLEX_FILL * HOLE_FULL));

export function complexesAt(s: DiscStructure, r: number, phi: number, cell: number, gate: number) {
  let sum = 0;
  for (const [k, size] of COMPLEX_SIZES.entries()) {
    const w = (1 - step(.12, .25, cell / size)) * step(.4, 1, r / size);
    if (!w) continue;
    const angle = phi + s.twist * COMPLEX_TWIST[k]! * det.log(r), c = HOLE_CELL * size;
    const X = r * det.cos(angle) / c + s.offset[0] + 5 * k, Y = s.hand * r * det.sin(angle) / c + s.offset[1] + 11 * k;
    const x = X + 1.5 * gamerNoise(.45 * X, .45 * Y, k + 80.5), y = Y + 1.5 * gamerNoise(.45 * X, .45 * Y, k + 90.5), i = Math.floor(x), j = Math.floor(y);
    const bend = det.exp(1.6 * gamerNoise(2 * x * HOLE_CELL, 2 * y * HOLE_CELL, k + 70.5));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = hash(i + a, j + b, 3 * k + 31), v = hash(i + a, j + b, 3 * k + 32);
      const full = step(0, .15, COMPLEX_SHARE[k]! - (u >>> 16) / 65536);
      if (!full) continue;
      const radius = .5 / HOLE_CELL * det.pow2(((u & 65535) / 65536 - .5));
      const d = det.hypot(x - i - a - (v >>> 16) / 65536, y - j - b - (v & 65535) / 65536) / radius * bend;
      if (d < 1) sum += w * full * (1 - step(0, 1, d));
    }
  }
  return 1 + gate * COMPLEX_PEAK * sum;
}

export function holesAt(s: DiscStructure, h: HoleSetting, r: number, phi: number, cell: number, local: number, gate: number) {
  const angle = phi + s.twist * (HOLE_TWIST / STRUCTURE_TWIST) * det.log(r), X = r * det.cos(angle), Y = s.hand * r * det.sin(angle);
  let gain = 1;
  for (const [k, size] of HOLE_SIZES.entries()) {
    const share = h.share * local * (1 - step(1, 2, size / h.reach)), w = 1 - step(.12, .25, cell / size);
    if (!w || !share) continue;
    const c = HOLE_CELL * size, x = X / c + s.offset[0] + 7 * k, y = Y / c + s.offset[1] + 13 * k, i = Math.floor(x), j = Math.floor(y);
    const bend = det.exp(1.8 * gamerNoise(1.5 * x * HOLE_CELL, 1.5 * y * HOLE_CELL, k + 40.5));
    const whole = Math.max(0, 1 + 3.5 * gamerNoise(2 * x * HOLE_CELL, 2 * y * HOLE_CELL, k + 55.5)) / 1.083;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = hash(i + a, j + b, 3 * k + 1), v = hash(i + a, j + b, 3 * k + 2);
      const full = step(0, .15, share - (u >>> 16) / 65536);
      if (!full) continue;
      const x2 = det.pow2(((u & 65535) / 65536 - .5)), radius = .5 / HOLE_CELL * x2, open = Math.min(1, size * x2 / (HOLE_THROUGH * h.reach));
      const d = det.hypot(x - i - a - (v >>> 16) / 65536, y - j - b - (v & 65535) / 65536) / radius * bend;
      if (d > 1.5) continue;
      const inside = 1 - step(.2, 1.15, d), rim = step(.7, 1.15, d) * (1 - step(1.15, 1.5, d));
      gain *= 1 + full * w * open * (HOLE_DEPTH[0] + (HOLE_DEPTH[1] - HOLE_DEPTH[0]) * (((u ^ v) >>> 8) & 255) / 255) * gate * (HOLE_RIM * rim * whole - inside);
    }
  }
  return gain;
}
export const HOLE_RIM = (() => {
  let inside = 0, rim = 0;
  for (let d = .0005; d < 1.5; d += .001) { inside += d * (1 - step(.2, 1.15, d)); rim += d * step(.7, 1.15, d) * (1 - step(1.15, 1.5, d)); }
  return inside / rim;
})();
