import { temperatureKFromPower } from '../../../core/physics/light/stellar';
import { lightSpeedMS } from '../../../core/physics/constants';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { SUN_KG, type Body, type StarSystem, type Spec } from '../record';

// source: cloud/disc-volume-4 (shots.py HERO)
export const FEEDING = 1e-4;
export const DISC_RG = 26, SHADOW_RG = Math.sqrt(27);
// source: cloud/disc-volume-4 (shots.py STATES), cloud/disc-volume-3 (jobs/others.json)
export const DISCS = {
  thin: { name: 'Thin, seen through', eddington: FEEDING, massSun: 4.5e10, outerRg: DISC_RG },
  opaque: { name: 'Thin, opaque', eddington: 6e-4, massSun: 4.5e10, outerRg: DISC_RG },
  thick: { name: 'Thick, near the brightest it can be', eddington: .4, massSun: 9e10, outerRg: 60 },
  torn: { name: 'Torn star', eddington: .5, massSun: 1e6, outerRg: 94 },
  hot: { name: 'Small and hot, of a hole of ten suns', eddington: .1, massSun: 10, outerRg: 66 },
} as const;
export type DiscState = keyof typeof DISCS;
const C = lightSpeedMS, LIMIT_W = 1.257e31;
/** GM/c^2 in m. */
export const gravityRadius = (mass: number) => G * mass / (C * C);
export function settleHole(b: Body): Body {
  b.radius = SHADOW_RG * gravityRadius(b.mass);
  b.temperature = b.warmth = temperatureKFromPower(b.fed!.eddington * LIMIT_W * b.mass / SUN_KG, b.radius);
  return b;
}
export const holeSystem = (spec: Spec): StarSystem => ({ spec, pairs: [], belts: [], bodies: [settleHole({ id: 'A', name: 'Black hole', kind: 'star', make: 'hole', about: null, orbit: null, mass: spec.mass * SUN_KG, radius: 1, temperature: 1,
  day: 1e7, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 1, air: 0, fed: { eddington: spec.fed!, disc: spec.disc ?? 'thin' } })] });
