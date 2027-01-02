import type { PopulationCount } from '../units';

export function allocatePopulation(capacities: readonly PopulationCount[], weights: readonly number[],
  target: PopulationCount): readonly PopulationCount[] {
  const heads = capacities.map(() => 0);
  const claims = capacities.flatMap((capacity, index) => capacity === 0 ? [] : [{
    capacity, index, weight: weights[index]!, saturation: capacity / weights[index]!,
  }]).sort((a, b) => a.saturation - b.saturation || a.index - b.index);
  let remaining = Math.min(target, capacities.reduce((sum, capacity) => sum + capacity, 0));
  let weightRemaining = claims.reduce((sum, claim) => sum + claim.weight, 0);
  let firstOpen = 0;
  for (const claim of claims) {
    if (remaining * claim.weight < claim.capacity * weightRemaining) break;
    heads[claim.index] = claim.capacity;
    remaining -= claim.capacity;
    weightRemaining -= claim.weight;
    firstOpen++;
  }
  const fractions = claims.slice(firstOpen).map(({ index, weight, capacity }) => {
    const ideal = remaining * weight / weightRemaining;
    const whole = Math.min(capacity, Math.floor(ideal));
    heads[index] = whole;
    return { index, remainder: ideal - whole, whole, capacity };
  }).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  let unplaced = remaining - fractions.reduce((sum, claim) => sum + claim.whole, 0);
  for (const claim of fractions) {
    if (unplaced === 0) break;
    if (claim.whole === claim.capacity) continue;
    heads[claim.index] = claim.whole + 1;
    unplaced--;
  }
  return heads;
}
