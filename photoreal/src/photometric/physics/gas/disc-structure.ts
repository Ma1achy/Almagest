// Kiloparsec structure of a gas disc: how far each arm wanders from its
// log spiral and how patchy the gas is between the arm spacing and the
// 0.35 kpc top period of the turbulent field (dust/gamer.ts). Read by the
// gas maps, the 64-bin mesh, the clouds and the young stars, so dust and
// star formation share one pattern. GPU twin: gas-maps.wgsl `structure`.
import { MILKY_WAY } from '../../milky-way';
import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { gamerNoise, gamerResolve } from '../dust/gamer';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** Periods in kpc. Shear narrows them across the pattern by about 2.6, so the last one meets the turbulent field. */
export const STRUCTURE_PERIODS = [8, 4, 2, 1] as const;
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
const SHIFT_FALL = .5, SHIFT_OCTAVES = 3;
const shiftTotal = Math.sqrt([0, 1, 2].reduce((s, k) => s + SHIFT_FALL ** (2 * k), 0));
export const LOG_GAIN = STRUCTURE_PERIODS.map((_, k) => LOG_FALL ** k / (logTotal * STRUCTURE_RMS));
export const SHIFT_GAIN = STRUCTURE_PERIODS.map((_, k) => k < SHIFT_OCTAVES ? SHIFT_FALL ** k / (shiftTotal * STRUCTURE_RMS) : 0);
/** Spread of ln(column) this field adds to atomic and molecular gas. */
export const LOG_SIGMA = { HI: .4, H2: .65 } as const;

/**
 * Scatter of a Milky Way arm about its log spiral, 1 sigma normal to the
 * arm: 336 + 36 (R - 8.15) pc (Reid+2019 arXiv:1910.03357, from masers of
 * young massive stars). Share ARM_CORE of it is the local thickness of the
 * lane, 95 pc at the Sun; the rest is the wander of its centre.
 */
export const armScatter = (r: number) => Math.max(.04, .336 + .036 * (r - 8.15));
const ARM_CORE = .283;
export const laneWidth = (r: number) => ARM_CORE * armScatter(r);
export const wanderWidth = (r: number) => Math.sqrt(1 - ARM_CORE ** 2) * armScatter(r);

export interface DiscStructure { twist: number; offset: readonly [number, number]; sun: number }
export function discStructure(ctx: GalaxyStructureContext): DiscStructure {
  const seed = ctx.params.seed >>> 0;
  return { twist: ctx.winding * STRUCTURE_TWIST,
    offset: [61 * randF32(seed, STREAM_PHOTO_DUST, 0, 62), 61 * randF32(seed, STREAM_PHOTO_DUST, 1, 62)],
    // The disc round the Sun is measured (named-clouds.ts, local-ism.ts).
    sun: (ctx.params.localBubble ?? 0) > 0 ? 1 : 0 };
}

/** Radius of the measured neighbourhood of the Sun where the random field fades out, kpc (Edenhofer+2024 map: 1.25 kpc). */
export const STRUCTURE_LOCAL = .8;

/**
 * `shift`: displacement normal to the arm in units of its rms; `log`: unit
 * normal log density. `cell` is the reader's cell in kpc: octaves with fewer
 * than two cells a period are left out.
 */
export function structureAt(s: DiscStructure, r: number, phi: number, cell: number) {
  const angle = phi + s.twist * Math.log(r), x = r * Math.cos(angle), y = r * Math.sin(angle);
  let shift = 0, log = 0;
  for (const [k, period] of STRUCTURE_PERIODS.entries()) {
    const w = gamerResolve(.5 * cell * Math.hypot(1, STRUCTURE_TWIST) / period);
    if (!w) continue;
    const px = x / period + s.offset[0] + 17 * k, py = y / period + s.offset[1] + 29 * k;
    log += w * LOG_GAIN[k]! * gamerNoise(px, py, k + .5);
    if (SHIFT_GAIN[k]) shift += w * SHIFT_GAIN[k]! * gamerNoise(px, py, k + 16.5);
  }
  const d2 = r * r + MILKY_WAY.r0Kpc ** 2 - 2 * r * MILKY_WAY.r0Kpc * Math.cos(phi);
  const gate = 1 - s.sun * Math.exp(-.5 * d2 / STRUCTURE_LOCAL ** 2);
  return { shift: gate * shift, log: gate * log, gate };
}
/** Lognormal of unit mean: a place the field fades out of keeps its ring's mean, not the median. */
export const patchGain = (sigma: number, log: number, gate: number) => Math.exp(sigma * log - .5 * (sigma * gate) ** 2);
