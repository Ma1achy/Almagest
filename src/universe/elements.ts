// source: IUPAC standard atomic weights, rounded as in tools/objects/elements/table.py
export const atomicMassU = {
  H: 1.008, He: 4.0026, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, Ne: 20.180, Na: 22.990,
  Mg: 24.305, Al: 26.982, Si: 28.085, S: 32.06, Cl: 35.45, Ar: 39.948, Ca: 40.078, Fe: 55.845, Ni: 58.693,
} as const;
export type Atom = keyof typeof atomicMassU;
export const atoms = Object.keys(atomicMassU) as Atom[];
export const elements = [...atoms, 'rest'] as const;
export type Element = typeof elements[number];
export type Inventory = Record<Element, number>;
export const inventory = (get: (e: Element) => number): Inventory => {
  const out = {} as Inventory;
  for (const e of elements) out[e] = get(e);
  return out;
};
export const totalMass = (x: Inventory) => elements.reduce((sum, e) => sum + x[e], 0);
export const atomsPerH = (x: Inventory, e: Atom) => x[e] / atomicMassU[e] / (x.H / atomicMassU.H);

// source: tools/objects/elements/galaxy.py, primordial helium and helium yield per unit of new metals
export const initialHelium = .247, heliumYield = 1.4;
export function fromMetalsPerH(mass: Inventory): Inventory {
  const metals = totalMass(mass) - mass.H - mass.He;
  const hydrogen = (1 - initialHelium) / (1 + (1 + heliumYield) * metals);
  return inventory(e => e === 'H' ? hydrogen : e === 'He' ? initialHelium + heliumYield * metals * hydrogen : mass[e] * hydrogen);
}
export function enrich(x: Inventory, changeDex: number) {
  const scale = 10 ** changeDex / x.H;
  return fromMetalsPerH(inventory(e => e === 'H' || e === 'He' ? 0 : x[e] * scale));
}
