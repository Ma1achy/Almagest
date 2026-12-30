import { exp } from '../../../../core/math/det';
import { each } from '../../../../core/math/geometry/components';
import { add, dot, scale, type Vector3 } from '../../../../core/math/vec';
import { phaseHg } from '../../../../core/physics/light/phase.twin';
import type { Incident, SunBeam } from '../../../../makers/shared/light/gives';
import { dropMoment } from './scattering';
import type { Medium } from './gives';

export interface Passage {
  readonly opticalDepth: number;
  readonly direct: number;
  readonly down: number;
}

export function through(medium: Medium, lengthM: number): Passage {
  const { extinctionPerKm, cover, rainPerKm, radiusUm, refractiveIndex } = medium;
  const rain = rainPerKm * lengthM / 1000;
  const cloud = extinctionPerKm * lengthM / 1000;
  const opticalDepth = cloud + rain;
  if (!opticalDepth) return { opticalDepth, direct: 1, down: 1 };
  const g = dropMoment(refractiveIndex, radiusUm);
  // source: conservative Eddington two-stream slab, R/T = 3(1-g)τ/4. Average the clear and covered beams after transport.
  const transmit = (depth: number) => 1 / (1 + 0.75 * (1 - g) * depth);
  const direct = exp(-rain) * (cover ? (1 - cover) + cover * exp(-cloud / cover) : 1);
  const down = (1 - cover) * transmit(rain) + (cover ? cover * transmit(rain + cloud / cover) : 0);
  return { opticalDepth, direct, down };
}

export interface LitSample {
  readonly sourceNmgySr: Vector3;
  readonly firstNmgySr: Vector3;
  readonly diffuseNmgySr: Vector3;
  readonly downNmgy: Vector3;
  readonly directNmgy: Vector3;
}

// source: cloud/planet-clouds-4 render.rs, two-lobe normalized droplet phase preserving forward diffraction and side/back geometric scatter.
function dropPhase(cosine: number, g: number) {
  if (g <= 0) return phaseHg(cosine, 0);
  return 0.72 * phaseHg(cosine, Math.min(0.95, g)) + 0.28 * phaseHg(cosine, -0.32 * g);
}

// source: cloud/planet-clouds-4 render.rs, diffusion solution of a conservative slab at transport depth t of total depth tt.
function eddington(t: number, tt: number, m: number) {
  const e = exp(-tt / m);
  const b = -m * (m * (1 - e) + (2 / 3) * (1 + e)) / (tt + 4 / 3);
  const a = m * m + (2 / 3) * (b + m);
  return Math.max(0, a + b * t - m * m * exp(-t / m));
}

export function scatter(medium: Medium, ray: Vector3, up: Vector3, light: Incident,
  above: Passage, shadows: readonly Passage[], below: Passage, groundNmgy?: Vector3, internalNmgySr?: Vector3): LitSample {
  const g = medium.radiusUm > 0 ? dropMoment(medium.refractiveIndex, medium.radiusUm) : 0;
  const q2 = Math.max(0.08, 1 - g);
  let downNmgy = scale(light.skyNmgy, above.down);
  let directNmgy: Vector3 = [0, 0, 0];
  let first: Vector3 = [0, 0, 0];
  let sunDiffuse: Vector3 = [0, 0, 0];
  let minSunDepth = Infinity;
  const tb = below.opticalDepth;
  const lower = 1 - below.down;
  function illuminate(beam: SunBeam, path: Passage) {
    const beamNmgy = scale(beam.directNmgy, 1 - beam.shadow);
    if (beam.shadow >= 1) return;
    const cosine = Math.max(0, dot(up, beam.sun));
    const phase = dropPhase(dot(ray, beam.sun), g);
    const ts = path.opticalDepth;
    if (ts < minSunDepth) minSunDepth = ts;
    first = add(first, beamNmgy, path.direct * phase);
    directNmgy = add(directNmgy, beamNmgy, path.direct * cosine);
    downNmgy = add(downNmgy, beamNmgy, path.down * cosine);
    // source: cloud/planet-clouds-4 render.rs, fitted Eddington multi-scatter source, low-order forward lobe and bounded ground bounce.
    const m0 = Math.max(cosine, 0.25 + 0.60 * exp(-ts * q2));
    const soft = 1.177 * (3 / (4 * Math.PI)) * eddington(ts * m0 * q2, (ts + tb) * m0 * q2, m0)
      / (1 + 0.20 * ts * q2);
    const lowOrder = (0.22 * exp(-0.262 * ts) + 0.12 * exp(-q2 * ts)) * m0 / Math.PI;
    const floorBounce = lower * path.down * cosine / (2 * Math.PI);
    sunDiffuse = add(sunDiffuse, beamNmgy, soft + lowOrder + floorBounce);
  }
  illuminate(light, shadows[0]!);
  light.others?.forEach((beam, i) => illuminate(beam, shadows[i + 1]!));
  const diffuseNmgySr = diffuseReturns(above, below, light.skyNmgy, sunDiffuse, minSunDepth, q2, groundNmgy);
  const sourceNmgySr = each(i => first[i]! + diffuseNmgySr[i]! + (internalNmgySr?.[i] ?? 0));
  return { sourceNmgySr, firstNmgySr: first, diffuseNmgySr, downNmgy, directNmgy };
}

function diffuseReturns(above: Passage, below: Passage, skyNmgy: Vector3, sunDiffuse: Vector3,
  minSunDepth: number, q2: number, groundNmgy?: Vector3): Vector3 {
  // source: cloud/planet-clouds-4 render.rs ambient sky infiltration and bounded ground/sky return without slab blowup.
  const lower = 1 - below.down;
  const skyIn = Number.isFinite(minSunDepth)
    ? 0.56 / (1 + 0.16 * minSunDepth) + 0.08 + 0.36 * exp(-(minSunDepth + below.opticalDepth) * q2 * 1.5)
    : above.down;
  const skyWeight = Math.min(1, 0.5 * above.down + 0.5 * skyIn);
  return each(i => {
    const skyDown = skyNmgy[i]! * skyWeight;
    const bounce = groundNmgy ? groundNmgy[i]! * below.down : 0;
    const upward = 0.45 * lower * skyDown + bounce;
    const skyDiffuse = (skyDown + upward) / (2 * Math.PI);
    return sunDiffuse[i]! + skyDiffuse;
  });
}
