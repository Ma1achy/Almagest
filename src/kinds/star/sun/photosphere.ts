import { atomsPerH, type Inventory } from '../../../universe/elements';
import { solarPerH } from '../../../universe/time/solar';

// source: stars-look-3 atmosphere.py, three donor groups by first ionisation potential.
// Numeric inputs describe the original solar-scaled study.
export function photosphere(input: Inventory | number) {
  if (typeof input === 'number') {
    const iron = 10 ** input;
    return { iron, helium: .085, massPerH: (1 + 4 * .085) * 1.01, sodium: 2.5e-6 * iron,
      metals: 1.1e-4 * iron, carbon: 3.5e-4 * iron, oxygen: iron, carbonScale: iron, sodiumScale: iron };
  }
  const sodium = atomsPerH(input, 'Na'), carbon = atomsPerH(input, 'C');
  return {
    iron: atomsPerH(input, 'Fe') / solarPerH('Fe'), helium: atomsPerH(input, 'He'), massPerH: 1 / input.H,
    sodium, carbon, metals: (['Mg', 'Al', 'Si', 'Ca', 'Fe', 'Ni'] as const).reduce((n, e) => n + atomsPerH(input, e), 0),
    oxygen: atomsPerH(input, 'O') / solarPerH('O'), carbonScale: carbon / solarPerH('C'), sodiumScale: sodium / solarPerH('Na'),
  };
}
export type Photosphere = ReturnType<typeof photosphere>;
