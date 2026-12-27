import { initialHelium, heliumYield } from '../../../universe/elements';
import data from './data/light/elements.json';

// Every element from a few numbers per place (docs/objects/elements.md). A place holds the amounts of its SOURCES, not
// its elements: core collapse, Type Ia, dying low-mass stars, r-process, each 1 at the Sun's birth. Inside an object a
// layer coordinate takes over. The tables are baked by tools/objects/elements/export.py, whose tests are the reference.

export type ElementName = 'H' | 'He' | 'C' | 'N' | 'O' | 'F' | 'Ne' | 'Na' | 'Mg' | 'Al' | 'Si' | 'P' | 'S' | 'Cl' | 'Ar' | 'K' | 'Ca' | 'Sc' | 'Ti' | 'V'
  | 'Cr' | 'Mn' | 'Fe' | 'Co' | 'Ni' | 'Cu' | 'Zn' | 'Se' | 'Kr' | 'Sr' | 'Ba' | 'Eu';
export const ALL_ELEMENTS = data.elements as ElementName[];
const at = Object.fromEntries(ALL_ELEMENTS.map((e, i) => [e, i])) as Record<ElementName, number>;
export const elementIndex = (e: ElementName) => at[e];
/** Mass fraction of each element at the solar mix. */
const SUN = (() => { const m = data.solarPerH.map((n, i) => n * data.mass[i]!), s = m.reduce((a, b) => a + b); return m.map(x => x / s); })();

/** Amounts of the four sources, solar = 1. */
export interface Sources { cc: number; ia: number; agb: number; r: number }
/** Primordial helium by mass, and helium made per unit of new metals. */
const HE0 = initialHelium, DY_DZ = heliumYield;

/** Mass fractions of every element for a mixture of sources. Linear, except that nitrogen needs the C and O a star was born with. */
export function mixture(s: Sources): Float64Array {
  const x = new Float64Array(ALL_ELEMENTS.length), k = [s.cc, s.ia, s.agb, s.r];
  let z = 0;
  for (let i = 2; i < x.length; i++) {
    let share = 0;
    for (let j = 0; j < 4; j++) share += k[j]! * data.share[j]![i]!;
    if (i === at.N) share = 0.25 * s.cc + 0.75 * s.agb * (0.25 + 0.6 * Math.min(3, Math.max(0, s.cc)));
    z += x[i] = SUN[i]! * share;
  }
  x[1] = HE0 + DY_DZ * z;
  x[0] = 1 - z - x[1];
  return x;
}
/**
 * Sources from what the engine carries now: 12 + log(O/H) relative to solar and [alpha/Fe]. Slow sources follow iron.
 * Replace by the stored amounts once the enrichment model feeds the gas field.
 */
export function sourcesFrom(logOxygen: number, alphaFe: number): Sources {
  const cc = 10 ** logOxygen, fe = 10 ** (logOxygen - alphaFe), f = data.share[0]![at.Fe]!, ia = Math.max(0, (fe - f * cc) / (1 - f));
  return { cc, ia, agb: 0.5 * (cc + ia), r: cc };
}
/** Number of atoms per hydrogen atom. */
export const perHydrogen = (x: ArrayLike<number>, e: ElementName) => x[at[e]]! / data.mass[at[e]]! / (x[0]! / data.mass[0]!);

export type Debris = 'coreCollapse' | 'chandra' | 'light';
/** Layer masses in solar masses from outside in. Core collapse: a star of birthMass that kept its envelope (II) or not. */
export function layerMasses(kind: Debris, birthMass = 15, envelope = true): number[] {
  if (kind !== 'coreCollapse') return [...data.typeIa[kind].mass];
  const a = data.coreCollapse.massAt['15'], b = data.coreCollapse.massAt['25'], w = Math.min(1.6, Math.max(-0.75, Math.log(birthMass / 15) / Math.log(25 / 15)));
  const m = a.map((v, i) => v ** (1 - w) * b[i]! ** w), rest = m.slice(1).reduce((p, q) => p + q);
  m[0] = !envelope ? 0.1 : birthMass < 30 ? Math.max(birthMass * (1 - 0.01 * (birthMass - 8)) - 1.5 - rest, 0.5) : 2;
  return m;
}
const layerTable = (kind: Debris) => (kind === 'coreCollapse' ? data.coreCollapse : data.typeIa[kind]).massFraction;
/**
 * Share of each layer at m, the mass of debris outside a point over all of it. Edges are smoothed by `mix` of the thinner
 * side. Plumes and overturned iron only change the m that is read, so they can never make or lose an element.
 */
export function layerWeights(masses: readonly number[], m: number, mix = 0.1): number[] {
  const all = masses.reduce((a, b) => a + b), w: number[] = [];
  let edge = 0, above = 1, sum = 0;
  masses.forEach((q, i) => {
    edge += q / all;
    const below = i === masses.length - 1 ? 0 : 0.5 * (1 + Math.tanh((m - edge) / Math.max(1e-6, mix * Math.min(edge, 1 - edge) + 1e-6)));
    w.push(Math.max(0, above - below)); sum += w[i]!; above = below;
  });
  return w.map(v => v / sum);
}
export function debris(kind: Debris, masses: readonly number[], m: number, mix = 0.1): Float64Array {
  const x = new Float64Array(ALL_ELEMENTS.length), t = layerTable(kind);
  layerWeights(masses, m, mix).forEach((w, l) => { for (let i = 0; i < x.length; i++) x[i]! += w * t[l]![i]!; });
  return x;
}

export type Isotope = keyof typeof data.isotopes;
/** Of a mass that began as nickel-56, the shares that are nickel, cobalt and iron after t days. Needs no storage: age decides. */
export function nickelChain(days: number): [ni: number, co: number, fe: number] {
  const a = data.isotopes.Ni56.meanLifeDays, b = data.isotopes.Co56.meanLifeDays, ni = Math.exp(-days / a), co = b / (b - a) * (Math.exp(-days / b) - ni);
  return [ni, co, 1 - ni - co];
}
/** Surface composition a star of birthMass leaves its planetary nebula with, atoms per hydrogen; others stay as they were born. */
export function dyingStar(birthMass: number, feh: number): Record<string, number> {
  const d = data.dying, cell = (ax: number[], v: number): [number, number] => {
    const x = Math.min(ax[ax.length - 1]!, Math.max(ax[0]!, v)); let i = 0; while (i < ax.length - 2 && ax[i + 1]! < x) i++;
    return [i, (x - ax[i]!) / (ax[i + 1]! - ax[i]!)];
  };
  const [i, a] = cell(d.birthMass, birthMass), [j, b] = cell(d.feh, feh);
  return Object.fromEntries(d.elements.map((e, k) => {
    const v = (p: number, q: number) => Math.log(d.perH[p]![q]![k]!);
    return [e, Math.exp((1 - a) * ((1 - b) * v(i, j) + b * v(i, j + 1)) + a * ((1 - b) * v(i + 1, j) + b * v(i + 1, j + 1)))];
  }));
}
