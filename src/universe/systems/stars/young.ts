import { radiusSunsFromLT } from '../../../core/physics/light/stellar';
import { AU, SUN_KG, SUN_M, type Body, type Orbit, type Spec, type StarSystem } from '../record';

/** What it is called, then of its star: light (suns), heat (K), mass (suns, a round number). */
export const YOUNG_DISCS: Readonly<Record<string, readonly [name: string, light: number, kelvin: number, mass: number]>> = {
  heavy: ['Heavy disc', .9, 3900, .6], young: ['Star being born', 2.5, 4000, .6], giants: ['Disc with two giants', 1, 4300, .8], main: ['Disc with three planets', 1.2, 4400, .9], vortex: ['Disc with a vortex', 14, 8800, 1.8], snow: ['Disc with snow lines', .6, 4000, .6],
  companion: ['Disc with a companion', 8, 7200, 1.6], infall: ['Disc fed from outside', 6, 6200, 1.5], broken: ['Broken disc', 9, 7600, 1.7], 'main-2': ['Disc in near infrared', 1.2, 4400, .9], 'broken-2': ['Broken disc, soft', 9, 7600, 1.7], boiled: ['Disc boiled by a hot star', 1, 4000, .6],
  needle: ['Debris disc, edge-on', 8.7, 8000, 1.75], 'off-centre': ['Debris ring, off centre', 16, 8600, 2], clumps: ['Debris belts with clumps', 6, 7500, 1.6], zodiacal: ['Zodiacal light', 1, 5772, 1],
  'age-0.1': ['A system at 100,000 years', 5.96208419, 3713.42052, 0.5], 'age-1': ['A system at 1 million years', 2.29520219, 4196.22043, 1], 'class-0': ['Star being born, at 80,000 years', 6.0, 4000.0, 0.5], 'class-1': ['Star being born, at 350,000 years', 3.0, 4000.0, 0.5], 'outburst': ['Star being born, in an outburst', 270.0, 6500.0, 0.5],
  'age-10': ['Belts at 10 million years', .6760539161785866, 4196.9174669372915, 1], 'age-100': ['Belts at 100 million years', .6807493257218951, 5533.436667700958, 1], 'age-5000': ['Belts at 5 billion years', .9747857989842639, 5707.281097025456, 1],
};
const JUPITER_M = 7.1492e7;
/** What grows in a named disc, where the gas about it was solved: distance (au), mass (of its star), and where it stands (rad). */
export const GROWN: Readonly<Record<string, readonly (readonly [au: number, share: number, at: number])[]>> = {
  main: [[28.6, .00025, 3.23442], [52, .001, 4], [109.2, .0006, 1.38379]], 'main-2': [[28.6, .00025, 3.23442], [52, .001, 4], [109.2, .0006, 1.38379]],
  giants: [[26.88, .0025, 3.63372], [46.08, .0018, 4.73231]], broken: [[49.6, .003, 6.05411]], 'broken-2': [[52.7, .003, 6.05411]], companion: [[138, .22, 5.19961]],
};
// source: 5e7786bb6 makers/cosmos/discs/planet-forming-disc.ts, the companion is a star of .05 suns and 3300 K; kinds/cosmos/birth-disc/optics.ts planetLight, a young giant is 1.6 Jupiters wide and 1500 K warm
const COMPANION = { light: .05, kelvin: 3300 }, GIANT = { jupiters: 1.6, kelvin: 1500 };
const aboutStar = (au: number, at: number): Orbit => ({ a: au * AU, e: 0, inc: 0, node: 0, peri: 0, phase: at / (2 * Math.PI) });
const shining = (id: string, name: string, light: number, kelvin: number, kg: number): Body => ({ id, name, kind: 'star', make: 'star', about: null, orbit: null, mass: kg, radius: radiusSunsFromLT(light, kelvin) * SUN_M, temperature: kelvin,
  day: 1e6, tilt: 0, lean: 0, turn: 0, locked: false, warmth: kelvin, air: 0 });
const giant = (i: number, au: number, kg: number, at: number): Body => ({ id: `A${i + 1}`, name: `Young giant ${i + 1}`, kind: 'planet', make: 'giant', about: 'A', orbit: aboutStar(au, at), mass: kg, radius: GIANT.jupiters * JUPITER_M, temperature: 0,
  day: 36e3, tilt: 0, lean: 0, turn: 0, locked: false, warmth: GIANT.kelvin, air: 1e5 });

export function youngSystem(spec: Spec): StarSystem {
  const [name, light, kelvin, mass] = YOUNG_DISCS[spec.birth!]!, kg = mass * SUN_KG, grown = GROWN[spec.birth!] ?? [], second = grown.find(([, share]) => share > .05);
  const bodies = [{ ...shining('A', name, light, kelvin, kg), birth: spec.birth! }, ...second ? [shining('B', 'Companion', COMPANION.light, COMPANION.kelvin, second[1] * kg)] : [], ...grown.filter(one => one !== second).map(([au, share, at], i) => giant(i, au, share * kg, at))];
  return { spec, pairs: second ? [{ id: 'AB', members: ['A', 'B'], about: null, orbit: aboutStar(second[0], second[2]) }] : [], belts: [], bodies };
}
