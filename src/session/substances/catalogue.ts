import { edited, patternBody, patternEdits } from './edits';
import { stuffById } from '../../core/physics/matter/substances/face';
import type { Stuff } from '../../core/physics/matter/substances/tables/numbers';
import { failed, succeeded, type Result } from '../../core/result';
import { recipeNamed } from '../../engine/simulate/matter/specimens';
import type { AnswerFault, Face, Take } from '../../universe/address/faces';
import type { Substances } from './gives';
import { sources } from './deposits';
import { groundAt } from './ground';

export function catalogue(seed: number, take: Take): Face<Substances> {
  return {
    of: async asked => {
      const { address } = asked;
      const changes = await patternEdits(take, asked);
      if (!changes.ok) return changes;
      const { edits, missing } = changes.value;
      const source = patternBody(address) ? await sources(take, asked) : undefined;
      const ground = source && groundAt(source, seed, asked, row => edited(row, edits));
      return succeeded({
        missingEdits: missing,
        arrange: row => edited(row, edits),
        deposits: source?.deposits,
        evidence: source?.evidence,
        at: spot => !ground ? failed({ kind: 'nothing-there', address, what: 'ground' }) : ground.ok ? ground.value(spot) : ground,
        stuff: ({ id, temperatureK, pressurePa }): Result<Stuff, AnswerFault> => {
          const found = stuffById(id);
          if (!found.ok) return failed({ kind: 'nothing-there', address, what: `substance '${id}'` });
          if (temperatureK !== undefined || pressurePa !== undefined)
            return failed({ kind: 'part-not-in-yet', what: 'substance properties at a given temperature or pressure' });
          return found;
        },
        material: name => {
          const recipe = recipeNamed(name, seed);
          return recipe ? succeeded(edited(recipe, edits))
            : failed({ kind: 'nothing-there', address, what: `material recipe '${name}'` });
        },
      });
    },
  };
}
