import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { AnswerFault, Face, PlaceAsked } from '../address/faces';
import type { StarPlace } from '../address';
import { placeParts, WHOLE_UNIVERSE } from '../address/place-key';
import { catalogueAddress } from '../catalogue/address';
import type { Common } from '../common';
import type { Address } from '../interface';
import type { Spec } from '../systems/record';
import { timeLimitWords } from '../time/limit-words';
import { stateAt, type AgeFault, type AgeState } from './face';
import { universeAgeAt } from './universe';

export function ageRefusal(error: AgeFault, address: string): Result<never, AnswerFault> {
  switch (error.kind) {
    case 'before-beginning': return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(error) });
    case 'beyond-law': return failed({ kind: 'outside-law', law: error.law, says: timeLimitWords(error) });
    case 'not-in-yet': return failed({ kind: 'part-not-in-yet', what: error.what });
    case 'address-not-found': return failed({ kind: 'nothing-there', address, what: error.why });
    case 'no-reader': return failed({ kind: 'not-loaded', face: 'catalogue', why: error.message });
    case 'body-not-found': return failed({ kind: 'nothing-there', address, what: `body ${error.body}` });
    default: return unhandled(error);
  }
}

export interface StarReference {
  readonly spec: Spec;
  readonly referenceMoment: PlaceAsked['moment'];
  catalogueAt(moment: PlaceAsked['moment']): Promise<Result<import('./gives').CatalogueStar, AnswerFault>>;
}

type ResolveStar = (galaxy: Address, star: StarPlace, moment: PlaceAsked['moment']) => Promise<Result<StarReference, AnswerFault>>;

type ReadGalaxy = (galaxy: Address, moment: PlaceAsked['moment']) => Promise<Result<AgeState, AgeFault>>;

export function agesFace(readGalaxy: ReadGalaxy, how: Common, resolveStar: ResolveStar): Face<AgeState> {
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
      const source = star ? await resolveStar(galaxy.value, star, moment) : succeeded(undefined);
      if (!source.ok) return source;
      const age = source.value
        ? stateAt({ spec: source.value.spec, referenceMoment: source.value.referenceMoment, body }, moment)
        : await readGalaxy(galaxy.value, moment);
      if (!age.ok) return ageRefusal(age.error, address);
      if (!source.value || age.value.phase === 'not yet' || age.value.phase === 'gone') return age;
      const catalogue = await source.value.catalogueAt(moment);
      if (!catalogue.ok) return catalogue;
      const ageGyr = body ? age.value.ageGyr : catalogue.value.ageGyr;
      return succeeded({ ...age.value, ageGyr, catalogue: catalogue.value });
    },
  };
}
