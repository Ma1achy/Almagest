/**
 * The shutter of a photo with the flash. The lamp is one of the engine's (engine/light/carried-lamps.ts); here is whether it fires, how long the shutter is open with it, and how
 * little light the camera can still work with in that time. The meter reads the very frame that is kept, with the flash in it, so no test flash of its own is drawn.
 */
import { flashFires } from '../../engine/light/carried-lamps';
import type { BodyScene } from '../body/scene';
import type { ObsState } from '../types';

/** cd/m2 of 1 nMgy an arcsec2, as the light meter has it (auto-exposure-hist.wgsl). */
const CD = 1.08e-4, GREY = .18;
/** Of a small camera, PRIOR: the shortest focal ratio, the highest and the plain sensitivity, the shutter that still meets its flash, its longest, s. */
export const SMALL = { ratio: 2.8, iso: 3200, plain: 100, meets: 1 / 60, longest: 30 } as const;
/** Light on the scene, lux, by the last reading of the meter (renderer.readExposurePlan): that under which a grey card would look as the picture does in the mean. Null before any. Without an exposure program the mean stands at some 9 hundredths of the white. */
export function sceneLux(plan: ArrayLike<number>, obs: Pick<ObsState, 'exposureProgram'>): number | null {
  const grey = obs.exposureProgram ? plan[2]! : .09 * plan[6]! * CD; return grey > 0 && Number.isFinite(grey) ? grey * Math.PI / GREY : null;
}
/** Seconds the shutter is open for a photo with the flash, or null where it does not fire. Slow leaves it open as long as the scene alone asks for, so that the background stays. */
export function flashSeconds(obs: Pick<ObsState, 'flash' | 'exposureProgram'>, plan: ArrayLike<number>): number | null {
  const lux = sceneLux(plan, obs); if (!obs.flash || !flashFires(obs.flash, lux)) return null;
  const own = obs.exposureProgram && plan[0]! > 0 ? plan[0]! : lux ? 12.5 * SMALL.ratio ** 2 * Math.PI / GREY / (lux * SMALL.plain) : SMALL.longest;
  return Math.min(own, obs.flash === 'slow' ? SMALL.longest : SMALL.meets);
}
/** The least light that can still be shown as white, nMgy an arcsec2: middle grey at the highest sensitivity in that time. What the flash does not reach stays dark. */
export const leastWhite = (flashS: number | null) => flashS ? 12.5 * SMALL.ratio ** 2 / (flashS * SMALL.iso) / GREY / CD : 0;
/** What the meter goes by: with the flash nothing is exposed by the fixed light of an old picture. */
export const metered = (scene: BodyScene | null, flashS: number | null): BodyScene | null => scene && flashS && (scene.exposed !== undefined || scene.greyAt !== undefined) ? { ...scene, exposed: undefined, greyAt: undefined } : scene;
