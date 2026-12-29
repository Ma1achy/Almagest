import { failed, succeeded } from '../../../core/result';
import { settledAirFits } from '../../../makers/built/settlements/people';
import type { WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Peoples } from '../../../makers/built/settlements/gives';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { peopleSites, worldPlan } from './world-plan';
import { worldRoutes } from './world-routes';

export async function openPeoples(take: Take, { how }: UniverseAsked): Promise<Face<Peoples>> {
  return { async of(asked): Promise<Answer<Peoples>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for peoples' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), world = { ...asked, address };
    const native = await atPlace(take, 'native-peoples', world);
    if (!native.ok && (native.error.kind !== 'nothing-there' || !star)) return native;
    if (!native.ok && how.imagined <= 0) {
      const age = await atPlace(take, 'ages', world);
      if (!age.ok) return age;
      if (age.value.body && !settledAirFits(age.value.body.air)) {
        return failed({ kind: 'nothing-there', address, what: 'air pressure that can support settlements' });
      }
    }
    const held = native.ok ? native : await atPlace(take, 'civilisations', { address: placeKey({ galaxy, star }), moment: world.moment });
    if (!held.ok) return held;
    const people = native.ok ? native.value : 'record' in held.value ? held.value.record : null;
    if (!people || people.bodyAddress !== address) return failed({ kind: 'nothing-there', address, what: 'peoples at this date' });
    const plan = await worldPlan(take, { address, moment: people.originMoment }, world.moment, people);
    let routed: Promise<Answer<WorldCivilisation>> | undefined;
    const open = async (): Promise<Answer<WorldCivilisation>> => {
      if (!plan.ok) return plan;
      const read = plan.value();
      if (!read.ok) return read;
      return succeeded(await worldRoutes(take, world, read.value));
    };
    return succeeded({
      people,
      world: () => routed ??= open(),
      sites: (spot, radiusM, most) => peopleSites(spot, radiusM, most, plan),
    });
  } };
}
