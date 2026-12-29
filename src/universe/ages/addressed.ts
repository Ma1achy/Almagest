import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { AnswerFault, Face, PlaceAsked } from '../address/faces';
import type { StarPlace } from '../address';
import { placeParts, WHOLE_UNIVERSE } from '../address/place-key';
import type { Sky } from '../catalogue';
import { catalogueAddress } from '../catalogue/address';
import type { Common } from '../common';
import type { Address } from '../interface';
import type { Spec } from '../systems/record';
import { timeLimitWords } from '../time/now';
import { stateAt, type AgeFault, type AgeState } from './face';
import { universeAgeAt } from './universe';

export function ageRefusal(error: AgeFault, address: string): Result<never, AnswerFault> {
  switch (error.kind) {
    case 'before-beginning': return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(error) });
    case 'beyond-law': return failed({ kind: 'outside-law', law: error.law, says: timeLimitWords(error) });
    case 'not-in-yet': return failed({ kind: 'part-not-in-yet', what: error.what });
    case 'address-not-found': return failed({ kind: 'nothing-there', address, what: error.why });
    case 'body-not-found': return failed({ kind: 'nothing-there', address, what: `There is no body ${error.body} here` });
    default: return unhandled(error);
  }
}

type ResolveStar = (galaxy: Address, star: StarPlace, address: string) => Result<Spec, AnswerFault>;

export function agesFace(sky: Sky, how: Common, resolveStar: ResolveStar): Face<AgeState> {
  return {
    async of({ address, moment }: PlaceAsked): Promise<Result<AgeState, AnswerFault>> {
      if (address === WHOLE_UNIVERSE) {
        const age = universeAgeAt(moment, how);
        return age.ok ? age : ageRefusal(age.error, address);
      }
      const parts = placeParts(address);
      if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'Choose a place address' });
      const galaxy = catalogueAddress(parts.value.galaxy);
      if (!galaxy.ok) return failed({ kind: 'nothing-there', address, what: 'Choose a galaxy address' });
      const { star, body, thing } = parts.value;
      if (thing) return failed({ kind: 'part-not-in-yet', what: 'the ages of things on the ground' });
      const source = star ? resolveStar(galaxy.value, star, address) : succeeded(undefined);
      if (!source.ok) return source;
      const age = stateAt(source.value ? { spec: source.value, body } : { sky, address: galaxy.value, how }, moment);
      return age.ok ? succeeded(age.value) : ageRefusal(age.error, address);
    },
  };
}
