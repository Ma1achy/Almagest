import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

export async function animalDensity(asked: PlaceAsked, take: Take): Promise<Answer<(spot: Spot) => Answer<number>>> {
  const minds = await atPlace(take, 'minds', asked);
  if (!minds.ok) return minds;
  const numbers = minds.value.numbers;
  if (!numbers) return failed({ kind: 'part-not-in-yet', what: 'animal numbers' });
  return succeeded((spot: Spot): Answer<number> => {
    const squareKilometreM2 = 1e6;
    const result = numbers(spot, squareKilometreM2);
    return result.ok ? succeeded(result.value.populations.reduce((total, row) => total + row.expectedCount, 0)) : result;
  });
}
