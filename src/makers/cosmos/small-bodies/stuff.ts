import { exp } from '../../../core/math/det';
import { draw } from '../../../core/random/chain';
import { densityOf } from '../../../core/physics/matter/substances/face';
import type { SmallBody } from './form';

export type Stuff = 'S' | 'C' | 'X' | 'V' | 'E' | 'D' | 'A' | 'I';

export interface StuffRecord {
  readonly code: Stuff;
  readonly name: string;
  readonly densityKgM3: number;
  readonly strengthPa: number;
  readonly albedo: number;
  readonly inertia: number;
  readonly minerals: Readonly<Record<string, number>>;
  readonly reflects: readonly (readonly [um: number, share: number])[];
}

// source: Bus-DeMeo asteroid taxonomy and exp/small-bodies mineral skin reflectance curves (0.35 to 5 um)
export const STUFF: Readonly<Record<Stuff, StuffRecord>> = {
  S: {
    code: 'S', name: 'Stony silicate', densityKgM3: densityOf('ordinary chondrite'), strengthPa: 1.2e4, albedo: 0.21, inertia: 200,
    minerals: { olivine: 0.42, pyroxene: 0.38, ironNickel: 0.16, plagioclase: 0.04 },
    reflects: [[0.35, 0.14], [0.45, 0.18], [0.55, 0.21], [0.7, 0.24], [0.95, 0.19], [1.2, 0.23], [1.6, 0.25], [2.2, 0.24], [5, 0.05]],
  },
  C: {
    code: 'C', name: 'Carbonaceous clay', densityKgM3: densityOf('carbonaceous chondrite'), strengthPa: 5e3, albedo: 0.055, inertia: 120,
    minerals: { phyllosilicate: 0.62, magnetite: 0.14, carbon: 0.14, olivine: 0.10 },
    reflects: [[0.35, 0.046], [0.45, 0.052], [0.55, 0.055], [0.7, 0.056], [0.95, 0.057], [1.2, 0.058], [1.6, 0.06], [2.2, 0.062], [5, 0.05]],
  },
  X: {
    code: 'X', name: 'Metallic core fragment', densityKgM3: densityOf('metallic regolith'), strengthPa: 5e4, albedo: 0.16, inertia: 600,
    minerals: { ironNickel: 0.82, troilite: 0.10, enstatite: 0.08 },
    reflects: [[0.35, 0.12], [0.45, 0.14], [0.55, 0.16], [0.7, 0.175], [0.95, 0.19], [1.2, 0.205], [1.6, 0.22], [2.2, 0.235], [5, 0.05]],
  },
  V: {
    code: 'V', name: 'Basaltic crust fragment', densityKgM3: densityOf('vestoid basalt'), strengthPa: 2e4, albedo: 0.34, inertia: 250,
    minerals: { pyroxene: 0.56, plagioclase: 0.36, ilmenite: 0.08 },
    reflects: [[0.35, 0.22], [0.45, 0.29], [0.55, 0.34], [0.7, 0.38], [0.95, 0.21], [1.2, 0.32], [1.6, 0.34], [2.2, 0.27], [5, 0.05]],
  },
  E: {
    code: 'E', name: 'Enstatite bright', densityKgM3: densityOf('enstatite achondrite'), strengthPa: 1.5e4, albedo: 0.44, inertia: 240,
    minerals: { enstatite: 0.86, plagioclase: 0.10, ironNickel: 0.04 },
    reflects: [[0.35, 0.36], [0.45, 0.41], [0.55, 0.44], [0.7, 0.46], [0.95, 0.46], [1.2, 0.47], [1.6, 0.48], [2.2, 0.48], [5, 0.05]],
  },
  D: {
    code: 'D', name: 'Dark organic and ice', densityKgM3: densityOf('comet ice-dust'), strengthPa: 2.5e3, albedo: 0.045, inertia: 50,
    minerals: { waterIce: 0.45, tholin: 0.25, tar: 0.20, silicateDust: 0.10 },
    reflects: [[0.35, 0.03], [0.45, 0.038], [0.55, 0.045], [0.7, 0.058], [0.95, 0.072], [1.2, 0.082], [1.6, 0.088], [2.2, 0.085], [5, 0.04]],
  },
  A: {
    code: 'A', name: 'Olivine mantle fragment', densityKgM3: densityOf('olivine achondrite'), strengthPa: 1.8e4, albedo: 0.24, inertia: 260,
    minerals: { olivine: 0.88, pyroxene: 0.08, ironNickel: 0.04 },
    reflects: [[0.35, 0.12], [0.45, 0.18], [0.55, 0.24], [0.7, 0.31], [0.95, 0.18], [1.2, 0.22], [1.6, 0.30], [2.2, 0.31], [5, 0.05]],
  },
  I: {
    code: 'I', name: 'Icy small moon', densityKgM3: 0.94 * densityOf('clear ice') + 0.03 * densityOf('tholin') + 0.03 * densityOf('tar'), strengthPa: 4e3, albedo: 0.58, inertia: 80,
    minerals: { waterIce: 0.94, tholin: 0.03, tar: 0.03 },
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
