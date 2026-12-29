import { radialPair, type GasFieldTables } from '../gas/gas-field';
import { KAPPA_D } from '../gas/metallicity';
import { atomicColumn, molecularColumn } from '../gas/profiles';

export function dustColumns(t: GasFieldTables, radiusKpc: number) {
  const pair = radialPair(t, radiusKpc);
  const hi = atomicColumn(t.profiles, radiusKpc);
  const h2 = molecularColumn(t.profiles, radiusKpc) / t.profiles.masses.mH2;
  const lift = (1 - pair.f) * pair.a.lift + pair.f * pair.b.lift;
  const inDisc = KAPPA_D * pair.dg * (1 - t.ep);
  return {
    atomic: inDisc * hi,
    carrying: (1 - pair.f) * pair.a.coldMean + pair.f * pair.b.coldMean,
    molecular: inDisc * h2 * t.mH2,
    lifted: pair.dg ? KAPPA_D * h2 * lift * t.ep * t.dustMass : 0,
    h2,
  };
}

export function meanDustColumn(t: GasFieldTables, radiusKpc: number) {
  const column = dustColumns(t, radiusKpc);
  return column.atomic * column.carrying + column.molecular + column.lifted;
}
