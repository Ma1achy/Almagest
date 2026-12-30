import { succeeded } from '../../../core/result';
import { bodyMatch } from '../../../universe/address/find';
import type { FindRequest } from '../../../universe/address/find';

export const findRinged = (ask: FindRequest) => ask.systems(candidate => {
  const { body } = candidate, ring = body.ring;
  return succeeded(!ring || ring.depth <= 0 ? [] : [{
    ...bodyMatch(candidate, `Ring optical depth ${ring.depth.toPrecision(3)}.`), radiusM: ring.outer,
  }]);
});

export const findGiants = (ask: FindRequest) => ask.systems(candidate => {
  const { body } = candidate;
  return succeeded(body.make !== 'giant' && body.make !== 'neptune' ? [] :
    [bodyMatch(candidate, `Giant world with a radius of ${body.radius.toPrecision(3)} m.`)]);
});
