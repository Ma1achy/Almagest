/** A black hole fed by a disc of gas, as a body of a system's record. Its size and its light follow from its mass and how fast it is fed. */
import * as det from '../../det';
import { G, STEFAN, SUN_KG, type Body, type StarSystem, type Spec } from '../record';

/** Share of the Eddington limit at which gas comes in: more is hotter and whiter. The first value is the study's own (cloud/disc-volume-4, shots.py HERO). */
export const FEEDING = 1e-4;
/** The disc's outer radius, GM/c^2, and the hole's shadow without spin: the root of 27. */
export const DISC_RG = 26, SHADOW_RG = Math.sqrt(27);
/** The three discs of cloud/disc-volume-4 (shots.py, STATES), and two of cloud/disc-volume-3 (jobs/others.json): how the study fed each, how heavy its hole was, and where it ends, GM/c^2. The order is the core's. */
export const DISCS = {
  thin: { name: 'Thin, seen through', eddington: FEEDING, massSun: 4.5e10, outerRg: DISC_RG },
  opaque: { name: 'Thin, opaque', eddington: 6e-4, massSun: 4.5e10, outerRg: DISC_RG },
  thick: { name: 'Thick, near the brightest it can be', eddington: .4, massSun: 9e10, outerRg: 60 },
  torn: { name: 'Torn star', eddington: .5, massSun: 1e6, outerRg: 94 },
  hot: { name: 'Small and hot, of a hole of ten suns', eddington: .1, massSun: 10, outerRg: 66 },
} as const;
export type DiscState = keyof typeof DISCS;
const C = 299792458, LIMIT_W = 1.257e31;
/** GM/c^2 in m. */
export const gravityRadius = (mass: number) => G * mass / (C * C);
/** Radius and heat of the ball that stands for it: as wide as the shadow, sending out in all what the disc does. */
export function settleHole(b: Body): Body {
  b.radius = SHADOW_RG * gravityRadius(b.mass);
  b.temperature = b.warmth = det.pow(b.fed!.eddington * LIMIT_W * b.mass / SUN_KG / (4 * Math.PI * b.radius ** 2 * STEFAN), .25);
  return b;
}
/** A hole alone. */
export const holeSystem = (spec: Spec): StarSystem => ({ spec, pairs: [], belts: [], bodies: [settleHole({ id: 'A', name: 'Black hole', kind: 'star', make: 'hole', about: null, orbit: null, mass: spec.mass * SUN_KG, radius: 1, temperature: 1,
  day: 1e7, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 1, air: 0, fed: { eddington: spec.fed!, disc: spec.disc ?? 'thin' } })] });
