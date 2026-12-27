import type { Day } from './body-frame';
/** The heat of whole spheres by place: where their suns stand through a day, and what each place sends out in the bands. The Planck law and one spectrum a substance (Kirchhoff); kinds/planet/land/heat.ts keeps the heat. */
import type { Bands } from '../../core/bands';
import { groundHeatSteps, briskHeat, greySoil, glowMap } from '../../kinds/planet/land/heat';
import { Kept } from './kept';
import { sentAt, type Sphere } from './scene';
const HEATS = new Kept<Float32Array>(32), heatKey = (s: Sphere, day: Day) => JSON.stringify([day.suns, day.spin, s.albedo, s.inertia]);
const heatOf = (s: Sphere, day: Day, suns: readonly Sphere[]) => () => groundHeatSteps(day.suns, day.spin, [greySoil(s, suns)]);
/** Ahead of its first picture, in slices. */
export const greySoon = (s: Sphere, day: Day, suns: readonly Sphere[]) => HEATS.soon(heatKey(s, day), heatOf(s, day, suns));
export function greyGlow(s: Sphere, day: Day, suns: readonly Sphere[], bands: Bands, brisk = false): Float32Array<ArrayBuffer> {
  return glowMap(brisk ? briskHeat(day.suns, day.spin, greySoil(s, suns)) : HEATS.get(heatKey(s, day), heatOf(s, day, suns)), [{ share: 1, sent: s.reflects ? um => sentAt(s.reflects!, um) : () => s.albedo! }], bands);
}
