import { exp, whole } from '../../../../core/math/det';
import { draw } from '../../../../core/random/chain';
import { broken } from '../../../../core/result';
import { blend } from '../../../shared/records/design/blend';
import { designs } from '../../../shared/records/design/designs';
import { sayFault } from '../../../shared/records/faults';
import { getPeopleBases, type PeopleBaseRecord } from '../records';
import { kelvinToCelsius, type Kelvin, type Ratio } from '../units';

const isPeople = (x: unknown): x is PeopleBaseRecord => typeof x === 'object' && x !== null && 'demography' in x && 'society' in x;

export function selectPeopleVariant(
  temperatureK: Kelvin,
  rainMYr: number,
  waterShare: Ratio,
  seed: number,
  includeOtherSocieties: boolean,
): { readonly record: PeopleBaseRecord; readonly parents: readonly [string, string]; readonly blendWeight: Ratio } {
  const candidates = getPeopleBases(includeOtherSocieties);
  const tempC = kelvinToCelsius(temperatureK);
  const scored = candidates.map(base => {
    const midC = 0.5 * (base.environment.tempRangeC[0] + base.environment.tempRangeC[1]);
    const halfC = Math.max(8, 0.5 * (base.environment.tempRangeC[1] - base.environment.tempRangeC[0]));
    const tempFit = exp(-whole((tempC - midC) / halfC, 2));
    const preferredWater = base.environment.medium === 'water' ? 0.9 : 0.55;
    const waterFit = exp(-whole((waterShare - preferredWater) / 0.35, 2));
    const rainFit = base.food.irrigationShare > 0.6 && base.food.paddy < 0.2
      ? exp(-whole((rainMYr - 0.35) / 0.55, 2))
      : base.food.paddy > 0.3
        ? exp(-whole((rainMYr - 2.2) / 0.9, 2))
        : exp(-whole((rainMYr - 1.0) / 0.8, 2));
    const noiseFit = 0.92 + 0.16 * draw(seed, 'people.select.fit', base.seed);
    return { base, score: tempFit * waterFit * rainFit * noiseFit };
  });
  scored.sort((a, b) => b.score - a.score || (a.base.id < b.base.id ? -1 : 1));
  const first = scored[0]!.base;
  const second = scored[1]?.base ?? first;
  const blendWeight = 0.15 + 0.35 * draw(seed, 'people.select.weight');
  const bases = designs(), idOf = (base: PeopleBaseRecord) => `people:${base.id}`;
  const mixed = blend(idOf(first), idOf(second), blendWeight, seed, bases), made = mixed.ok ? mixed.value : broken(sayFault(mixed.error));
  const record = isPeople(made.body) ? { ...made.body, seed } : broken(`${made.id} is no people`);
  return { record, parents: [first.id, second.id], blendWeight };
}
