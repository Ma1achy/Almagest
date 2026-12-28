import { starIrradianceWm2 } from '../../../../core/physics/light/stellar';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { places } from '../../../../universe/systems/orbits/orbit';
import { bodyOf, stars, type StarSystem } from '../../../../universe/systems/record';
import { upAt } from '../../../shared/happenings/sky';
import { dot } from '../../terrain/noise';

export interface Daylit {
  readonly system?: StarSystem;
  readonly bodyId?: string;
  readonly starWarmthK?: number;
  readonly starFluxWm2?: number;
  readonly dayS: number;
  readonly tiltRad: number;
  readonly lockedToStar?: boolean;
}

export interface Illumination { readonly starWarmthK: number; readonly starFluxWm2: number; readonly starCosineZenith: number }

export function illuminationAt(world: Daylit, dir: Vector3, at: Moment): Illumination {
  const { system } = world, body = system && world.bodyId ? bodyOf(system, world.bodyId) : undefined;
  const all = system && body ? places(system, at) : undefined, here = body && all?.get(body.id);
  if (system && body && all && here) {
    const up = upAt(system, body, dir, at);
    let lead = { flux: 0, warmthK: world.starWarmthK ?? 5772, cosine: 0 }, total = 0;
    for (const sun of stars(system)) {
      const there = all.get(sun.id);
      if (!there) continue;
      const to: Vector3 = [there[0] - here[0], there[1] - here[1], there[2] - here[2]], awayM = Math.hypot(...to);
      if (!(awayM > 0)) continue;
      const flux = starIrradianceWm2(sun.radius, sun.temperature, awayM);
      total += flux;
      if (flux > lead.flux) lead = { flux, warmthK: sun.temperature, cosine: dot(up, to) / awayM };
    }
    return { starWarmthK: lead.warmthK, starFluxWm2: world.starFluxWm2 ?? total, starCosineZenith: Math.max(0, lead.cosine) };
  }
  // source: a world that is in no system is lit as the Earth is: the solar constant 1361 W/m2 from a star of 5772 K.
  const turn = world.dayS > 0 ? 2 * Math.PI * phase(at, rate(world.dayS)) : 0;
  const sun: Vector3 = [Math.cos(turn), -Math.sin(turn), 0.2 * Math.sin(world.tiltRad)];
  const cosine = world.lockedToStar ? dir[0] : dot(dir, sun) / Math.hypot(...sun);
  return { starWarmthK: world.starWarmthK ?? 5772, starFluxWm2: world.starFluxWm2 ?? 1361, starCosineZenith: Math.max(0, cosine) };
}
