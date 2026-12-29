// Kiloparsec structure of a gas disc: how far each arm wanders from its
// log spiral and how patchy the gas is between the arm spacing and the
// 0.35 kpc top period of the turbulent field (dust/gamer.ts). Read by the
// gas maps, the 64-bin mesh, the clouds and the young stars, so dust and
// star formation share one pattern. GPU twin: gas-maps.wgsl `structure`.
import { isAccepted } from '../../generator';
import { MILKY_WAY } from '../../milky-way';
import { randF32 } from '../../../core/rng';
import { STREAM_PHOTO_DUST } from '../../../core/streams';
import { gamerNoise, gamerResolve } from '../dust/gamer';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** Periods in kpc. Shear narrows them across the pattern by about 2.6, so the last one meets the turbulent field. */
export const STRUCTURE_PERIODS = [8, 4, 2, 1, .5] as const;
/**
 * Mean strain of structure that forms round and is sheared for one epicycle:
 * half of q Omega (2 pi / kappa), which is pi / sqrt 2 in a flat rotation curve
 * (Toomre 1981 swing amplification; pitch about 24 degrees).
 */
export const STRUCTURE_TWIST = Math.PI / Math.SQRT2;
/** rms of the gradient noise on the half-integer planes used here. */
export const STRUCTURE_RMS = .2863;
/**
 * Amplitude per octave of the log density: a face-on column with power
 * k^-beta has octave rms k^(1 - beta / 2). beta 2.3 lies between the LMC
 * (2.18 +- 0.05) and M31 (2.46 +- 0.14), Koch+2020 arXiv:1912.09459.
 */
const LOG_FALL = 2 ** (1 - 2.3 / 2);
const logTotal = Math.sqrt(STRUCTURE_PERIODS.reduce((s, _, k) => s + LOG_FALL ** (2 * k), 0));
const SHIFT_FALL = .7;
const shiftTotal = Math.sqrt(STRUCTURE_PERIODS.reduce((s, _, k) => s + SHIFT_FALL ** (2 * k), 0));
export const LOG_GAIN = STRUCTURE_PERIODS.map((_, k) => LOG_FALL ** k / (logTotal * STRUCTURE_RMS));
export const LOG_TOTAL = Math.sqrt(LOG_GAIN.reduce((s, g) => s + g * g, 0));
export const SHIFT_GAIN = STRUCTURE_PERIODS.map((_, k) => SHIFT_FALL ** k / (shiftTotal * STRUCTURE_RMS));
/**
 * Spread of ln(column) this field adds to atomic and molecular gas, over 0.5 to 8 kpc. A column spectrum of slope -2.3 has
 * nearly as much of its variance above 0.5 kpc as in the four octaves below it, whose spread is near 0.7 in molecular gas
 * (fill-tables.ts, gamer.ts); at .22 the turbulent field alone was seen, as even small dashes over a smooth disc.
 */
export const LOG_SIGMA = { HI: .4, H2: .8 } as const;
/** The Milky Way's scene, fitted from within, keeps its own, and so does the accepted look, whose groups of young stars go by it. */
const LOG_SIGMA_HOME = { HI: .15, H2: .22 } as const;
export const logSigma = (s: DiscStructure) => s.calm ? LOG_SIGMA_HOME : LOG_SIGMA;
/** More of it along an arm's lane, which gathers into cloud complexes with gaps between them (assumed). */
export const LANE_SIGMA = .65;

/**
 * Scatter of a Milky Way arm about its log spiral, 1 sigma normal to the
 * arm: 336 + 36 (R - 8.15) pc (Reid+2019 arXiv:1910.03357, from masers of
 * young massive stars). Taken as half thickness of the lane and half wander of its
 * centre, in variance: 240 pc each at the Sun (assumed).
 */
export const armScatter = (r: number) => Math.max(.04, .336 + .036 * (r - 8.15));
const ARM_CORE = Math.SQRT1_2;
export const laneWidth = (r: number) => ARM_CORE * armScatter(r);
export const wanderWidth = (r: number) => Math.sqrt(1 - ARM_CORE ** 2) * armScatter(r);

/**
 * Clouds do not lie on one plane: this part of the molecular layer's rms height is displacement of whole patches of it
 * (the structure's shift field, .5 to 8 kpc), the rest their own thickness, so the layer is as high as before but torn. Assumed.
 */
export const RIPPLE = .6;
/** Bending of the pattern, kpc: over what length and how far (rms). Assumed. */
export const STRUCTURE_BEND = { period: 2.6, reach: .75 } as const;

export interface DiscStructure { twist: number; offset: readonly [number, number]; sun: number; /** Patches of the Milky Way's spread (logSigma). */ calm: boolean; /** Share of the bending: 1 for the gas of any disc but ours, none for stars. */ bend: number }
export function discStructure(ctx: GalaxyStructureContext): DiscStructure {
  const seed = ctx.params.seed >>> 0, home = (ctx.params.localBubble ?? 0) > 0, calm = home || isAccepted(ctx.params);
  // Trailing like the arms, phi = winding ln(r) / tan(pitch).
  return { twist: -ctx.winding * STRUCTURE_TWIST,
    offset: [61 * randF32(seed, STREAM_PHOTO_DUST, 0, 62), 61 * randF32(seed, STREAM_PHOTO_DUST, 1, 62)],
    // The disc round the Sun is measured (named-clouds.ts, local-ism.ts).
    sun: home ? 1 : 0, calm, bend: calm ? 0 : 1 };
}

/** Radius (Gaussian) of the neighbourhood of the Sun where the random field fades out, kpc: the named clouds that stand in for it lie at .12-.4 kpc. */
export const STRUCTURE_LOCAL = .3;

/** Atomic and molecular gas at the Sun over their ring's means: the ring's own atomic column, and 1.0 Msun/pc^2 of H2 (McKee+2015 arXiv:1509.05334) where the ring has 2.3. */
export const SUN_COLUMN = [1, .43] as const;

/**
 * Ridged noise with the plain noise's mean and rms: gas swept up by shear and
 * shells lies in long lanes with wide hollows between them, not in round
 * blobs. Off centre, so the lanes stay open (assumed).
 */
const RIDGE = { off: .15, mean: .2645, rms: .1896 } as const;
const ridge = (n: number) => (RIDGE.mean - Math.abs(n + RIDGE.off)) * (STRUCTURE_RMS / RIDGE.rms);

/**
 * `shift`: displacement normal to the arm in units of its rms; `log`: unit
 * normal log density. `cell` is the reader's cell in kpc: octaves with fewer
 * than two cells a period are left out. Without `shifted` the displacement, half the work, is left at 0.
 */
export function structureAt(s: DiscStructure, r: number, phi: number, cell: number, shifted = true) {
  const angle = phi + s.twist * Math.log(r), x0 = r * Math.cos(angle), y0 = r * Math.sin(angle);
  // Streaming bends the pattern over a few kpc, or its long lanes would run side by side like grooves.
  const wx = x0 / STRUCTURE_BEND.period + s.offset[0], wy = y0 / STRUCTURE_BEND.period + s.offset[1], reach = s.bend * STRUCTURE_BEND.reach * step(.5, 3, r) / STRUCTURE_RMS;
  const x = x0 + reach * gamerNoise(wx, wy, 60.5), y = y0 + reach * gamerNoise(wx, wy, 61.5);
  let shift = 0, log = 0, kept = 0;
  for (let k = 0; k < STRUCTURE_PERIODS.length; k++) {
    const period = STRUCTURE_PERIODS[k]!, w = gamerResolve(.5 * cell * Math.hypot(1, STRUCTURE_TWIST) / period);
    if (!w) continue;
    const px = x / period + s.offset[0] + 17 * k, py = y / period + s.offset[1] + 29 * k;
    // Patches wider than the orbit are only a gradient; the rest take their share of the spread.
    const within = step(.4, 1, r / period) * LOG_GAIN[k]!;
    kept += within * within;
    log += w * within * ridge(gamerNoise(px, py, k + .5));
    if (shifted) shift += w * SHIFT_GAIN[k]! * gamerNoise(px, py, k + 16.5);
  }
  log *= LOG_TOTAL / Math.sqrt(kept || 1);
  const d2 = r * r + MILKY_WAY.r0Kpc ** 2 - 2 * r * MILKY_WAY.r0Kpc * Math.cos(phi);
  const gate = 1 - s.sun * Math.exp(-.5 * d2 / STRUCTURE_LOCAL ** 2);
  return { shift: gate * shift, log: gate * log, gate };
}
/** Lognormal of unit mean: a place the field fades out of keeps its ring's mean, not the median. */
export const patchGain = (sigma: number, log: number, gate: number) => Math.exp(sigma * log - .5 * (sigma * gate) ** 2);

/**
 * Superbubble holes. Size counts fall as N(D) dD ~ D^-2.6 in the Milky Way
 * (Ehlerova & Palous 2013 arXiv:1301.4003) and D^-2.7 +- 0.6 in the SMC
 * (Staveley-Smith+1997; -2.8 +- 0.4 expected from the H II regions, Oey &
 * Clarke 1997), so each octave of size covers nearly the same share of the
 * disc. Shells cover 0.4 of the outer Milky Way's disc (lower limit, Ehlerova
 * & Palous 2005 astro-ph/0503443). The cover grows with the square root of
 * the star formation rate: more bubbles, in gas of higher pressure (assumed).
 */
export const HOLE_SIZES = [1, .5, .25] as const;       // kpc, middle of an octave of diameters
export const HOLE_CELL = 1.5;                          // lattice cell over the diameter
/** Share of a full lattice's area inside its holes: pi / 4 <x^2> / HOLE_CELL^2, x log-uniform over the octave. */
export const HOLE_FULL = Math.PI / 4 * (2 - .5) / (2 * Math.LN2) / HOLE_CELL ** 2;
const HOLE_COVER = .4;
/** Occupied share of the lattice cells at the solar star formation rate. */
export const HOLE_SUN = (1 - (1 - HOLE_COVER) ** (1 / HOLE_SIZES.length)) / HOLE_FULL;
/** Star formation at the Sun, Msun / pc^2 / Gyr: the model's own molecular column over its depletion time. */
export const SFR_SUN = 2.8;
/** Largest diameter over the layer's height sigma / nu_z: a bubble that breaks out of the layer stops growing. Assumed; supergiant shells of the LMC are near 1 kpc. */
const HOLE_REACH = 6;
/** Strain of a hole's shear over its life, about half an epicycle on average. Assumed. */
export const HOLE_TWIST = STRUCTURE_TWIST / 2;
/** Share of the gas swept out of a hole: from a third in old, refilling ones to nearly all of it in young ones. Assumed. */
export const HOLE_DEPTH = [.3, .85] as const;
/** Height of the layer over a hole's diameter at which it takes all of a column: smaller holes sit inside the layer. */
const HOLE_THROUGH = 4 / HOLE_REACH;
export interface HoleSetting { share: number; reach: number }
export const holeSetting = (sfr: number, height: number): HoleSetting => ({ share: Math.min(.9, HOLE_SUN * Math.sqrt(sfr / SFR_SUN)), reach: HOLE_REACH * height });

const hash = (x: number, y: number, k: number) => {
  let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(k, 0xcb1ab31f)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Cloud complexes: few large, many small. The Milky Way's clouds follow
 * dN / dM ~ M^-1.6 (Rice+2016 arXiv:1602.02791, inner disc). At one surface
 * density M ~ D^2, so a halving of size takes 2^-0.8 of the mass and there are
 * 2.3 times as many. `COMPLEX_MASS` of a ring's gas is in them, at up to
 * 1 + `COMPLEX_PEAK` times the gas around, sheared longer the larger they are.
 * Those three choices are assumed.
 */
export const COMPLEX_SIZES = [1.6, .8, .4] as const;    // kpc, middle of an octave of diameters
const COMPLEX_MASS = .2;
export const COMPLEX_PEAK = 3;
const COMPLEX_FALL = 2 ** -.8;
/** Strain of each size over the structure's own: a larger complex lives longer. */
export const COMPLEX_TWIST = [1, .8, .6] as const;
/** Mean over a complex's area of 1 - smoothstep(0, 1, d). */
const COMPLEX_FILL = .3;
/** Occupied share of the lattice cells per size. */
export const COMPLEX_SHARE = COMPLEX_SIZES.map((_, k) =>
  COMPLEX_MASS / (1 - COMPLEX_MASS) * COMPLEX_FALL ** k / COMPLEX_SIZES.reduce((s, _x, j) => s + COMPLEX_FALL ** j, 0) / (COMPLEX_PEAK * COMPLEX_FILL * HOLE_FULL));

/** Gas gathered into complexes at a place, 1 outside them (the ring is normalised afterwards). */
export function complexesAt(s: DiscStructure, r: number, phi: number, cell: number, gate: number) {
  let sum = 0;
  for (const [k, size] of COMPLEX_SIZES.entries()) {
    const w = (1 - step(.12, .25, cell / size)) * step(.4, 1, r / size);
    if (!w) continue;
    const angle = phi + s.twist * COMPLEX_TWIST[k]! * Math.log(r), c = HOLE_CELL * size;
    const X = r * Math.cos(angle) / c + s.offset[0] + 5 * k, Y = r * Math.sin(angle) / c + s.offset[1] + 11 * k;
    // The lattice itself is bent, so its rows do not show as even spurs.
    const x = X + 1.5 * gamerNoise(.45 * X, .45 * Y, k + 80.5), y = Y + 1.5 * gamerNoise(.45 * X, .45 * Y, k + 90.5), i = Math.floor(x), j = Math.floor(y);
    const bend = Math.exp(1.6 * gamerNoise(2 * x * HOLE_CELL, 2 * y * HOLE_CELL, k + 70.5));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = hash(i + a, j + b, 3 * k + 31), v = hash(i + a, j + b, 3 * k + 32);
      const full = step(0, .15, COMPLEX_SHARE[k]! - (u >>> 16) / 65536);
      if (!full) continue;
      const radius = .5 / HOLE_CELL * 2 ** ((u & 65535) / 65536 - .5);
      const d = Math.hypot(x - i - a - (v >>> 16) / 65536, y - j - b - (v & 65535) / 65536) / radius * bend;
      if (d < 1) sum += w * full * (1 - step(0, 1, d));
    }
  }
  return 1 + gate * COMPLEX_PEAK * sum;
}

/** Gas left by the holes at a place, mean 1: swept inside, piled up on the rim. `local` scales the share of filled cells. */
export function holesAt(s: DiscStructure, h: HoleSetting, r: number, phi: number, cell: number, local: number, gate: number) {
  const angle = phi + s.twist * (HOLE_TWIST / STRUCTURE_TWIST) * Math.log(r), X = r * Math.cos(angle), Y = r * Math.sin(angle);
  let gain = 1;
  for (const [k, size] of HOLE_SIZES.entries()) {
    const share = h.share * local * (1 - step(1, 2, size / h.reach)), w = 1 - step(.12, .25, cell / size);
    if (!w || !share) continue;
    const c = HOLE_CELL * size, x = X / c + s.offset[0] + 7 * k, y = Y / c + s.offset[1] + 13 * k, i = Math.floor(x), j = Math.floor(y);
    // Ragged edges: the distance is bent by noise of half the hole's size.
    const bend = Math.exp(1.8 * gamerNoise(1.5 * x * HOLE_CELL, 1.5 * y * HOLE_CELL, k + 40.5));
    // Broken rims: from none to about three times the even rim along the shell, one on average.
    const whole = Math.max(0, 1 + 3.5 * gamerNoise(2 * x * HOLE_CELL, 2 * y * HOLE_CELL, k + 55.5)) / 1.083;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = hash(i + a, j + b, 3 * k + 1), v = hash(i + a, j + b, 3 * k + 2);
      const full = step(0, .15, share - (u >>> 16) / 65536);
      if (!full) continue;
      const x2 = 2 ** ((u & 65535) / 65536 - .5), radius = .5 / HOLE_CELL * x2, open = Math.min(1, size * x2 / (HOLE_THROUGH * h.reach));
      const d = Math.hypot(x - i - a - (v >>> 16) / 65536, y - j - b - (v & 65535) / 65536) / radius * bend;
      if (d > 1.5) continue;
      // A rim from 1 to 1.4 radii, thickest at 1.1, holds what left the inside (its integral over area is matched).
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
