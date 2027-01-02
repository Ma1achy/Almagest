import { succeeded } from '../../../core/result';
import { bodyMatch } from '../../../universe/address/find';
import type { FindRequest } from '../../../universe/address/find';

export const findPulsars = (ask: FindRequest) => ask.systems(candidate => {
  const { body } = candidate, compact = body.compact;
  return succeeded(compact?.kind !== 'neutron star' || !compact.caps.length ? [] : [
    bodyMatch(candidate, `Neutron star with active polar caps and a period of ${Math.abs(body.day).toPrecision(3)} s.`),
  ]);
});
