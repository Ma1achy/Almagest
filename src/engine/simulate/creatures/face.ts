import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { atPlace } from '../../run/fields/addressed';
import { bodyOf } from '../../../makers/life/creatures/face';
import type { GrownBody } from '../../../makers/life/creatures/growth/types';
import type { Bodies } from '../../../makers/life/creatures/gives';
import { speciesFromWeb } from '../../../makers/life/creatures/growth/web-species';
import { bodyHabitat, speciesMedia } from './habitat';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';

export function openBodies(take: Take, { seed, how }: UniverseAsked): Face<Bodies> {
  return { async of(asked): Promise<Answer<Bodies>> {
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    const habitat = await bodyHabitat(take, asked, how.imagined > 0);
    if (!habitat.ok) return habitat;
    return succeeded({
      grown({ species, individual, ageShare, spot }): Answer<GrownBody> {
        const web = life.value.web(spot);
        if (!web.ok) return web;
        const found = web.value.species.find(({ record }) => record.id === species);
        if (!found) return failed({ kind: 'nothing-there', address: asked.address, what: `species ${species} at this place and date` });
        if (found.record.origin === 'imagined' && how.imagined <= 0) {
          return failed({ kind: 'off', face: 'bodies', giver: 'imagined life' });
        }
        if (!Number.isSafeInteger(individual) || !Number.isFinite(ageShare) || ageShare < 0 || ageShare > 1) {
          return failed({ kind: 'outside-law', law: 'individual growth', says: 'Give a whole individual number and an age share from zero to one.' });
        }
        const { media, habits } = speciesMedia(found.record);
        const conditions = habitat.value.at(web.value, found, media, spot);
        if (!conditions.ok) return conditions;
        const { world, home, windVectorMS, orbitalPeriodS } = conditions.value, worldSeed = byName(seed, 'world', web.value.address);
        const input = speciesFromWeb(found, media, habits, world, { ...home, seed: worldSeed });
        if (!input.ok) return failed({ kind: 'part-not-in-yet', what: 'a body near ' + input.error.species });
        const name = String(individual);
        const individualSeed = byName(byName(worldSeed, 'species', species), 'individual', name);
        const built = bodyOf(input.value, { id: name, seed: individualSeed, ageShare, windVectorMS, orbitalPeriodS }, asked.moment);
        return built.ok ? built : failed({
          kind: 'outside-law', law: built.error.kind,
          says: 'reason' in built.error ? String(built.error.reason) : `Cannot grow the body of ${species}`,
        });
      },
    });
  } };
}
