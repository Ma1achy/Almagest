/**
 * Stars with the disc in which their planets form, and old ones with belts of debris, as bodies of a system's record. What the disc is made of is the picture's matter
 * (photometric/body/birth/record.ts, belts.ts), under the same names; here stand the star's light and heat, which must be the same (tests/unit/birth-scenes.test.ts), and a mass that fits them.
 */
import { SUN_K, SUN_KG, SUN_M, type Body, type Spec, type StarSystem } from './record';

/** What it is called, then of its star: light (suns), heat (K), mass (suns, a round number). */
export const YOUNG_DISCS: Readonly<Record<string, readonly [name: string, light: number, kelvin: number, mass: number]>> = {
  heavy: ['Heavy disc', .9, 3900, .6], young: ['Star being born', 2.5, 4000, .6], giants: ['Disc with two giants', 1, 4300, .8], main: ['Disc with three planets', 1.2, 4400, .9], vortex: ['Disc with a vortex', 14, 8800, 1.8], snow: ['Disc with snow lines', .6, 4000, .6],
  companion: ['Disc with a companion', 8, 7200, 1.6], infall: ['Disc fed from outside', 6, 6200, 1.5], broken: ['Broken disc', 9, 7600, 1.7], 'main-2': ['Disc in near infrared', 1.2, 4400, .9], 'broken-2': ['Broken disc, soft', 9, 7600, 1.7], boiled: ['Disc boiled by a hot star', 1, 4000, .6],
  'heavy-2': ['Heavy disc, soft', .9, 3900, .6], 'young-2': ['Star being born, soft', 2.5, 4000, .6], 'gap-2': ['A planet in the gap it cleared', 9, 7600, 1.7], 'surface-2': ['Low over a disc, soft', 1.2, 4400, .9],
  // As seededBirth draws them (photometric/body/birth/seeded.ts).
  'seed-1': ['Disc from a seed, 1', 0.5871704230709969, 3941.2203574113832, 0.63], 'seed-2': ['Disc from a seed, 2', 3.7941071334425573, 6577.109313386244, 1.7], 'seed-3': ['Disc from a seed, 3', 3.22365837117823, 5862.851811346423, 1.6], 'seed-4': ['Disc from a seed, 4', 1.015313589824603, 4205.539061646262, 0.84], 'seed-5': ['Disc from a seed, 5', 0.206324636033354, 3508.382441931262, 0.37], 'seed-6': ['Disc from a seed, 6', 1.3591730512070013, 4380.6799592048665, 0.98], 'seed-7': ['Disc from a seed, 7', 9.931954568032248, 7899.844782630236, 1.9], 'seed-8': ['Disc from a seed, 8', 0.9145043888880555, 4149.014958595562, 0.8], 'seed-9': ['Disc from a seed, 9', 0.8636036053240604, 4119.352664267886, 0.78], 'seed-10': ['Disc from a seed, 10', 0.142801205949638, 3401.25797656919, 0.3],
  needle: ['Debris disc, edge-on', 8.7, 8000, 1.75], 'off-centre': ['Debris ring, off centre', 16, 8600, 2], clumps: ['Debris belts with clumps', 6, 7500, 1.6], zodiacal: ['Zodiacal light', 1, 5772, 1],
  'age-0.1': ['A system at 100,000 years', 5.96208419, 3713.42052, 0.5], 'age-1': ['A system at 1 million years', 2.29520219, 4196.22043, 1], 'class-0': ['Star being born, at 80,000 years', 6.0, 4000.0, 0.5], 'class-1': ['Star being born, at 350,000 years', 3.0, 4000.0, 0.5], 'outburst': ['Star being born, in an outburst', 270.0, 6500.0, 0.5],
  'age-10': ['Belts at 10 million years', .6760539161785866, 4196.9174669372915, 1], 'age-100': ['Belts at 100 million years', .6807493257218951, 5533.436667700958, 1], 'age-5000': ['Belts at 5 billion years', .9747857989842639, 5707.281097025456, 1],
};
export function youngSystem(spec: Spec): StarSystem {
  const [name, light, kelvin, mass] = YOUNG_DISCS[spec.birth!]!, star: Body = { id: 'A', name, kind: 'star', make: 'star', about: null, orbit: null, mass: mass * SUN_KG, radius: Math.sqrt(light) * (SUN_K / kelvin) ** 2 * SUN_M, temperature: kelvin,
    day: 1e6, tilt: 0, lean: 0, turn: 0, locked: false, warmth: kelvin, air: 0, birth: spec.birth! };
  return { spec, pairs: [], belts: [], bodies: [star] };
}
