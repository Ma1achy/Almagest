/**
 * What one spiral arm is like at one place: how strong, how wide, and where it
 * breaks. Gas, dust, births and the older stars' arms all read it, so an arm is weak or
 * gone in all of them at once. Lengths run along the arm in kpc, so features
 * are as long in the outer disc as in the inner. Drawn from the seed alone;
 * the setting only scales the departures (0: every arm even and alike).
 *
 * Arms are chains of straighter segments near 5 kpc long; their strength varies
 * arm to arm by 0.1 to 0.25 (sigma of ln), more in many-armed discs
 * (Savchenko & Reshetnikov 2013). The spreads of strength and width along the arm, and the gaps, are assumed.
 */
import { randF32 } from '../../../core/rng';
import { STREAM_PHOTO_VARIATION } from '../../../core/streams';
import { SCENE_RD } from '../units';
import { gamerNoise } from '../dust/gamer';
import { boxMullerF32 } from '../../subsystems/disc-pattern';
import { smoothstep01 } from '../smooth';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** Correlation lengths along the arm (kpc) and spreads (ln) of its strength and width. */
export const ARM_RUN = { strength: [5, 1.8], width: 3.2, sigma: [.38, .3], spread: .32, gap: 4.5 } as const;
/** rms of gamerNoise on half-integer planes. */
const RMS = .2863;
export interface ArmState { gain: number; width: number }

/** Strength of the departures: 0 none, 1 like measured discs, 2 doubled. The Milky Way's arms are measured, so 0 there. */
export const armScale = (ctx: GalaxyStructureContext) => ctx.params.scaffoldOnly ? 0 : Math.max(0, Math.min(3, ctx.params.asymmetry ?? ((ctx.params.localBubble ?? 0) > 0 ? 0 : 1)));

export function armState(ctx: GalaxyStructureContext, arm: number, kpc: number): ArmState {
  const s = armScale(ctx);
  if (!s) return { gain: 1, width: 1 };
  const seed = ctx.params.seed >>> 0, u = (lane: number) => randF32(seed, STREAM_PHOTO_VARIATION, 8300 + arm, lane);
  // Length along a log spiral from the centre.
  const run = kpc * Math.hypot(1, ctx.tanPitch) / Math.max(ctx.tanPitch, .08), at = 61 * u(0);
  const n = (length: number, lane: number) => gamerNoise(run / length + at, 7 * arm + .37 + 3 * lane, 9.5 + lane) / RMS;
  const own = (ctx.params.arms > 2 ? .24 : .14) * boxMullerF32(u(1), u(2));
  const [a, b] = ARM_RUN.sigma, wave = a * n(ARM_RUN.strength[0], 0) + b * n(ARM_RUN.strength[1], 1);
  // A gap is a place where a slow draw falls low: short, and never whole.
  const gap = 1 - .8 * smoothstep01(.9, 1.7, n(ARM_RUN.gap, 2)) * Math.min(1, s);
  // Each arm fades at its own radius.
  const end = (3.1 + 1.7 * u(3)) * SCENE_RD * ctx.units.kpcPerUnit, fade = 1 - .85 * smoothstep01(.75 * end, 1.25 * end, kpc) * Math.min(1, s);
  return { gain: Math.exp(s * (own + wave) - .5 * s * s * (a * a + b * b)) * gap * fade, width: Math.exp(s * ARM_RUN.spread * n(ARM_RUN.width, 3)) };
}
