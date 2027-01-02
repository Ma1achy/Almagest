import { galaxiesOf } from '../census/causes';
import type { CatalogueCauses } from './cosmology';

export function catalogueKey(seed: number, causes?: CatalogueCauses): string {
  const laws = causes && galaxiesOf(causes);
  if (causes?.cosmology) return seed + '/' + JSON.stringify({ ...laws, cosmology: causes.cosmology });
  return laws ? seed + '/' + JSON.stringify(laws) : String(seed);
}
