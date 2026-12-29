import * as det from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { steps, type Moment } from '../../../../../universe/time/clock';
import { fallSampleAt, type Falling, type FallSample } from './sample';

export interface Craft { readonly massKg: number; readonly areaM2: number; readonly drag: number }

// source: the Galileo probe of 339 kg under 1.3 m across its heat shield, drag near 1 once its chute was let go (Seiff et al. 1998 J. Geophys. Res. 103, 22857).
export const PROBE: Craft = { massKg: 339, areaM2: 1.2, drag: 1 };

export interface FallStep extends FallSample { readonly afterS: number }

const FROM_BAR = 0.1, A_DECADE = 4, DEEPEST_BAR = 1e7;

export function descent(falling: Falling, direction: Vector3, from: Moment, craft: Craft = PROBE): readonly FallStep[] {
  const out: FallStep[] = [];
  let afterS = 0, before: FallSample | undefined;
  const first = Math.round(det.log10(FROM_BAR) * A_DECADE), last = Math.round(det.log10(DEEPEST_BAR) * A_DECADE);
  for (let k = first; k <= last; k++) {
    const bar = det.pow10(k / A_DECADE);
    const sample = fallSampleAt(falling, direction, bar, from + steps(afterS));
    if (before) {
      const density = (before.densityKgM3 + sample.densityKgM3) / 2;
      // source: terminal fall, weight equal to drag, v = sqrt(2 m g / (rho Cd A)).
      const speedMS = Math.sqrt(2 * craft.massKg * falling.world.gravityMS2 / (density * craft.drag * craft.areaM2));
      afterS += (before.altitudeM - sample.altitudeM) / speedMS;
    }
    before = sample;
    out.push({ ...sample, afterS });
    if (!sample.holds.length) break;
  }
  return out;
}
