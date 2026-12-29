import { distancesOf } from './distances';
import { expansionOf } from './expansion';
import { haloesOf } from './haloes';
import { historyOf } from './history';
import { today, type CosmicNumbers } from './numbers';
import { ripplesOf } from './ripples';

export { today, type CosmicNumbers };
export { firstLightRedshift } from './numbers';

export function cosmologyOf(input: CosmicNumbers) {
  const numbers = Object.freeze({ ...input });
  const law = expansionOf(numbers);
  const history = historyOf(law);
  const distances = distancesOf(law, history);
  const ripples = ripplesOf(numbers);
  const haloes = haloesOf(law, ripples.sigmaRadiusMpc, history.growth);
  const baryonShare = numbers.ordinaryMatterShare / numbers.matterShare;
  return { numbers, baryonShare, ...law, ...history, ...distances, ...ripples, ...haloes };
}

let current: ReturnType<typeof cosmologyOf> | undefined;
export const defaultCosmology = () => current ??= cosmologyOf(today);
export const ageGyr = (z: number) => defaultCosmology().ageGyr(z);
export const expansion = (z: number) => defaultCosmology().expansion(z);
