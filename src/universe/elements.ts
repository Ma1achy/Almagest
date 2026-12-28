import * as det from '../core/math/det';
// source: IUPAC standard atomic weights, rounded as in tools/studies/objects/elements/table.py
export const atomicMassU = {
  H: 1.008, He: 4.0026, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, Ne: 20.180, Na: 22.990,
  Mg: 24.305, Al: 26.982, Si: 28.085, S: 32.06, Cl: 35.45, Ar: 39.948, Ca: 40.078, Fe: 55.845, Ni: 58.693,
} as const;
export type Atom = keyof typeof atomicMassU;
export const atoms = Object.keys(atomicMassU) as Atom[];
export const elements = [...atoms, 'rest'] as const;
export type Element = typeof elements[number];
export type Inventory = Record<Element, number>;
export const inventory = (get: (e: Element) => number): Inventory => ({
  H: get('H'), He: get('He'), Li: get('Li'), C: get('C'), N: get('N'), O: get('O'),
  Ne: get('Ne'), Na: get('Na'), Mg: get('Mg'), Al: get('Al'), Si: get('Si'), S: get('S'),
  Cl: get('Cl'), Ar: get('Ar'), Ca: get('Ca'), Fe: get('Fe'), Ni: get('Ni'), rest: get('rest'),
});
const zero = inventory(() => 0);
export const emptyInventory = (): Inventory => ({ ...zero });
export const totalMass = (x: Inventory) => x.H + x.He + x.Li + x.C + x.N + x.O + x.Ne + x.Na + x.Mg
  + x.Al + x.Si + x.S + x.Cl + x.Ar + x.Ca + x.Fe + x.Ni + x.rest;
export const atomsPerH = (x: Inventory, e: Atom) => x[e] / atomicMassU[e] / (x.H / atomicMassU.H);

// source: tools/studies/objects/elements/galaxy.py, primordial helium and helium yield per unit of new metals
export const initialHelium = .247, heliumYield = 1.4;
export function fromMetalsPerH(mass: Inventory): Inventory {
  const metals = totalMass(mass) - mass.H - mass.He;
  const hydrogen = (1 - initialHelium) / (1 + (1 + heliumYield) * metals);
  return inventory(e => e === 'H' ? hydrogen : e === 'He' ? initialHelium + heliumYield * metals * hydrogen : mass[e] * hydrogen);
}
export function enrich(x: Inventory, changeDex: number) {
  const scale = det.pow10(changeDex) / x.H;
  return fromMetalsPerH(inventory(e => e === 'H' || e === 'He' ? 0 : x[e] * scale));
}
