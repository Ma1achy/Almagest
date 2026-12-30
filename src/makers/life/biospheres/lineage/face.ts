import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Face, Take, UniverseAsked } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import { elapsedGyr } from '../../../../universe/time/now';
import { branchAt, livingAt } from './branch';
import { worldOfBody } from './planet/from-body';
import type { Lineage } from './gives';
import { knockOn } from './knockon';
import { seededAtlas } from './planet/places';
import { worldChanges } from './planet/recorded';

export function openLineage(take: Take, _universe: UniverseAsked): Face<Lineage> {
  return {
    async of(asked): Promise<Result<Lineage, AnswerFault>> {
      const parts = placeParts(asked.address);
      if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for a tree of life' });
      const ages = await take('ages'), changes = await take('changes');
      if (!ages.ok) return ages;
      if (!changes.ok) return changes;
      const aged = await ages.value.of(asked), kept = await changes.value.of(asked);
      if (!aged.ok) return aged;
      if (!kept.ok) return kept;
      const { body, ageGyr, system } = aged.value;
      if (!body || ageGyr === null || !system) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world at this date' });
      const today = ageGyr - elapsedGyr(asked.moment), before = worldOfBody(system.system, body, today);
      if (!before.ok) return before;
      const recorded = worldChanges(kept.value, today);
      if (!recorded.ok) return recorded;
      const world = { ...before.value, changes: recorded.value }, atlas = seededAtlas(world.seed);
      return succeeded({
        world,
        living: age => livingAt(world, atlas, age),
        branch: (id, age) => branchAt(world, atlas, id, age),
        changed: age => recorded.value.length ? knockOn(before.value, world, atlas, age) : [],
      });
    },
  };
}
