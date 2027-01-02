import { exp } from '../../../core/math/det';
import { draw } from '../../../core/random/chain';
import { STUFF_SUBSTANCES } from '../../../core/physics/matter/substances/face';
import { broken } from '../../../core/result';
import type { SmallBody } from './form';

export type Stuff = 'S' | 'C' | 'X' | 'V' | 'E' | 'D' | 'A' | 'I';

export interface StuffRecord {
  readonly densityKgM3: number;
  readonly strengthPa: number;
  readonly albedo: number;
  readonly inertia: number;
  readonly reflects: readonly (readonly [um: number, share: number])[];
}

// source: Bus-DeMeo asteroid taxonomy. Cohesion of a rubble pile, Pa, and thermal inertia of its loose surface are not in the shared table
function ofShared(id: string, strengthPa: number, inertia: number): StuffRecord {
  const found = STUFF_SUBSTANCES.find(substance => substance.id === id) ?? broken(`the shared table holds ${id}`);
  const { um, sent, body } = found;
  const reflects = um.map((at, i) => [at, sent[i]!] as const);
  const green = um.indexOf(0.55);
  return { densityKgM3: body!.densityKgM3, strengthPa, albedo: sent[green]!, inertia, reflects };
}

const iceMoonKgM3 = () => {
  const of = (id: string) => ofShared(id, 0, 0).densityKgM3;
  return 0.94 * of('clear ice') + 0.03 * of('tholin') + 0.03 * of('tar');
};

export const STUFF: Readonly<Record<Stuff, StuffRecord>> = {
  S: ofShared('ordinary chondrite', 1.2e4, 200),
  C: ofShared('carbonaceous chondrite', 5e3, 120),
  X: ofShared('metallic regolith', 5e4, 600),
  V: ofShared('vestoid basalt', 2e4, 250),
  E: ofShared('enstatite achondrite', 1.5e4, 240),
  D: ofShared('comet ice-dust', 2.5e3, 50),
  A: ofShared('olivine achondrite', 1.8e4, 260),
  // source: Bus-DeMeo asteroid taxonomy and exp/small-bodies mineral skin reflectance curves, ice 0.94, tholin 0.03, tar 0.03
  I: {
    densityKgM3: iceMoonKgM3(), strengthPa: 4e3, albedo: 0.58, inertia: 80,
    reflects: [[0.35, 0.50], [0.45, 0.55], [0.55, 0.58], [0.7, 0.59], [0.95, 0.54], [1.2, 0.45], [1.6, 0.22], [2.2, 0.18], [5, 0.04]],
  },
};

export function stuffOf(o: SmallBody, kelvin: number, dark = false): Stuff {
  const a = draw(o.seed, 'small.stuff');
  const rare = draw(o.seed, 'small.rare');
  if (o.icy && (o.from === 'moon' || o.from === 'ring')) return 'I';
  if (o.icy || o.from === 'comet' || o.from === 'cold' || kelvin < 125) return 'D';
  if (dark) return 'C';
  if (rare < 0.09) return rare < 0.05 ? 'X' : rare < 0.07 ? 'V' : rare < 0.08 ? 'A' : 'E';
  // source: exp/small-bodies main-belt S-to-C heliocentric transition around 172 K
  return a < 1 / (1 + exp((kelvin - 172) / 9)) ? 'C' : 'S';
}

export const reflectsOf = (stuff: Stuff) => STUFF[stuff].reflects;
