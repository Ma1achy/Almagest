import { stuffById } from '../../core/physics/matter/substances/face';
import type { Stuff } from '../../core/physics/matter/substances/tables/numbers';
import { failed, succeeded, type Result } from '../../core/result';
import { isKindOfMatter, KINDS } from '../../engine/simulate/matter/kinds';
import type { AnswerFault, Face } from '../../universe/address/faces';
import type { Substances } from './gives';

export function catalogue(seed: number): Face<Substances> {
  return {
    of: async ({ address }) => succeeded({
      stuff: ({ id, temperatureK, pressurePa }): Result<Stuff, AnswerFault> => {
        const found = stuffById(id);
        if (!found.ok) return failed({ kind: 'nothing-there', address, what: `substance '${id}'` });
        if (temperatureK !== undefined || pressurePa !== undefined)
          return failed({ kind: 'part-not-in-yet', what: 'substance properties at a given temperature or pressure' });
        return found;
      },
      material: name => isKindOfMatter(name)
        ? succeeded(KINDS[name](seed))
        : failed({ kind: 'nothing-there', address, what: `material recipe '${name}'` }),
    }),
  };
}
