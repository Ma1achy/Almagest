import { succeeded } from '../../core/result';
import { wet } from '../../makers/land/planet-sites/living/record';
import { planetFacts } from '../../makers/land/planet-sites/living/of-body';
import type { FindRequest } from '../../universe/address/find';
import { bodyMatch } from '../../universe/address/find';

export const findSeas = (ask: FindRequest) => ask.systems(candidate => {
  const { body, system } = candidate;
  return succeeded(body.make === 'sea' && wet(planetFacts(system, body)) ? [bodyMatch(candidate, 'This world has liquid seas.')] : []);
});
