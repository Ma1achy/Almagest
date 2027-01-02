import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { PeopleHere } from '../../../makers/built/space-works/levels';
import { evaluateSystemSpaceWorks } from '../../../makers/built/space-works/levels';
import type { Works } from '../../../makers/built/space-works/gives';
import { worksLight } from '../../../makers/built/space-works/light';
import { terminalsOf } from '../../../makers/built/space-works/terminals';
import { atPlace } from '../../run/fields/addressed';

import { flightsOf } from './flight';

export async function openWorks(take: Take, { how }: UniverseAsked): Promise<Face<Works>> {
  return { async of(asked: PlaceAsked): Promise<Answer<Works>> {
    if (!(how.peoples > 0)) return failed({ kind: 'off', face: 'works', giver: 'space-works' });
    const place = placeParts(asked.address);
    if (!place.ok || !place.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star for space works' });
    const { galaxy, star, body: bodyId } = place.value;
    const address = placeKey({ galaxy, star });
    const born = await atPlace(take, 'births', { address, moment: asked.moment });
    if (!born.ok) return born;
    const { system } = born.value;
    if (bodyId && !system.bodies.some(body => body.id === bodyId)) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a body at this date' });
    }
    const bodies = system.bodies.filter(body => body.kind === 'planet' || body.kind === 'moon' || body.kind === 'dwarf');
    const answers = await Promise.all(bodies.map(body => atPlace(take, 'peoples', {
      address: placeKey({ galaxy, star, body: body.id }), moment: asked.moment,
    })));
    const here: PeopleHere[] = [];
    for (const [index, answer] of answers.entries()) {
      if (answer.ok) here.push({ body: bodies[index]!, record: answer.value.people });
      else if (answer.error.kind !== 'nothing-there') return answer;
    }
    if (here.length && !system.spec.elements) return failed({ kind: 'part-not-in-yet', what: 'the system element inventory for space works' });
    const works = evaluateSystemSpaceWorks(system, address, asked.moment, here, how.imagined > 0);
    return succeeded<Works>({ ...works, system, light: worksLight(system, works), terminals: terminalsOf(works),
      ...flightsOf(take, system, address, asked.moment, here, how.imagined > 0) });
  } };
}
