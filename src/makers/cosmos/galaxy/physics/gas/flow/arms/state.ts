// source: cloud/galaxy-real src/photometric/physics/gas/arm-state.ts, what one arm is like at one place: how strong, how wide, and where it breaks
import { randF32 } from '../../../../../../../core/random/rng';
import { risingRamp as smoothstep01 } from '../../../../../../../core/math/smooth';
import { SCENE_RD } from '../../../../../../../core/physics/dynamics/units';
import { STREAM_PHOTO_VARIATION } from '../../../../../../../universe/stream/names';
import { boxMullerF32 } from '../../../../subsystems/disc/rotation';
import type { GalaxyStructureContext } from '../../../../subsystems/galaxy-field';
import { gamerNoise } from '../../../dust/gamer';
import { unevenScale } from '../uneven';

// source: Savchenko & Reshetnikov 2013: arms are chains of pieces near 5 kpc long, as strong as each other within .1 to .25 in ln. ESTIMATE: the other lengths in kpc, the spreads and the gaps
const RUN = { strength: [5, 1.8], width: 3.2, sigma: [.38, .3], spread: .32, gap: 4.5 } as const;
const NOISE_RMS = .2863;

export interface ArmState { readonly gain: number; readonly width: number }
const EVEN: ArmState = { gain: 1, width: 1 };

export function armState(ctx: Pick<GalaxyStructureContext, 'params' | 'tanPitch' | 'units'>, arm: number, kpc: number): ArmState {
  const s = unevenScale(ctx.params), full = Math.min(1, s);
  if (!s) return EVEN;
  const seed = ctx.params.seed >>> 0, u = (lane: number) => randF32(seed, STREAM_PHOTO_VARIATION, 8300 + arm, lane);
  const run = kpc * Math.hypot(1, ctx.tanPitch) / Math.max(ctx.tanPitch, .08), at = 61 * u(0);
  const noise = (length: number, lane: number) => gamerNoise(run / length + at, 7 * arm + .37 + 3 * lane, 9.5 + lane) / NOISE_RMS;
  const own = (ctx.params.arms > 2 ? .24 : .14) * boxMullerF32(u(1), u(2));
  const [a, b] = RUN.sigma, wave = a * noise(RUN.strength[0], 0) + b * noise(RUN.strength[1], 1);
  const gap = 1 - .8 * smoothstep01(.9, 1.7, noise(RUN.gap, 2)) * full;
  const end = (3.1 + 1.7 * u(3)) * SCENE_RD * ctx.units.kpcPerUnit, fade = 1 - .85 * smoothstep01(.75 * end, 1.25 * end, kpc) * full;
  return { gain: Math.exp(s * (own + wave) - .5 * s * s * (a * a + b * b)) * gap * fade, width: Math.exp(s * RUN.spread * noise(RUN.width, 3)) };
}
