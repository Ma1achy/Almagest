import { atomicMassU, atomsPerH, fromMetalsPerH, inventory, type Atom, type Inventory } from '../../../../../universe/elements';
import { solarPerH } from '../../../../../universe/time/solar';
import { ALL_ELEMENTS, elementIndex, mixture, sourcesFrom } from '../../physics/elements';

export const OTHER_ELEMENTS = ALL_ELEMENTS.filter(e => !(e in atomicMassU));
export const OXYGEN_MASS_PER_H_SOLAR = (solarPerH('O') * atomicMassU.O) / atomicMassU.H;

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function inventoryFrom(logOxygenRelSolar: number, alphaDex: number): { readonly inventory: Inventory; readonly ironDex: number; readonly sources: ReturnType<typeof sourcesFrom> } {
  const srcs = sourcesFrom(logOxygenRelSolar, alphaDex);
  const weights = mixture(srcs);
  const scale = (OXYGEN_MASS_PER_H_SOLAR * srcs.cc) / Math.max(1e-30, weights[elementIndex('O')]!);
  const raw = inventory(() => 0);
  for (const atom of Object.keys(atomicMassU) as Atom[]) {
    if (atom === 'H' || atom === 'He') continue;
    raw[atom] = atom === 'Li'
      ? (solarPerH('Li') * srcs.cc * atomicMassU.Li) / atomicMassU.H
      : weights[elementIndex(atom)]! * scale;
  }
  raw.rest = OTHER_ELEMENTS.reduce((sum, e) => sum + weights[elementIndex(e)]!, 0) * scale;
  const inv = fromMetalsPerH(raw);
  return { inventory: inv, ironDex: Math.log10(Math.max(1e-9, atomsPerH(inv, 'Fe') / solarPerH('Fe'))), sources: srcs };
}
