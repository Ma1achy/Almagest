import type { Inventory } from '../../../../../universe/elements';
import { composition } from '../../abundances';

// source: low density collisionally excited emissivity proportional to ion abundance at fixed Te and U.
// Relative to the grid's O/H trend, using the existing Nicholls and Jenkins reference mixture.
export function lineAbundance(oh: number, elements: Inventory) {
  const reference = composition(oh, 'ionised', 100, 0).gas;
  const gas = composition(oh, 'ionised', 100, 0, elements).gas;
  return { N: gas.N / reference.N, S: gas.S / reference.S, O: gas.O / reference.O };
}
