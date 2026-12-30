import { townSurvey } from '../../../makers/built/settlements/town/survey';
import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import { settledAirFits } from '../../../makers/built/settlements/people';
import type { WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Peoples } from '../../../makers/built/settlements/gives';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { peopleSites, worldPlans } from './world-plan';
import { worldRoutes } from './world-routes';

export async function openPeoples(take: Take, { how }: UniverseAsked): Promise<Face<Peoples>> {
  const worldPlan = worldPlans(take);
  interface Survey {
    plan: ReturnType<typeof worldPlan>;
    routed?: Promise<Answer<WorldCivilisation>>;
  }
  const worlds = new BoundedMap<string, Survey>(4);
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
    const changes = await atPlace(take, 'changes', world);
    if (!changes.ok) return changes;
    const cacheKey = `${address}@${world.moment}/${changes.value.version}`;
    const survey = worlds.getOrMake(cacheKey, () => ({
      plan: worldPlan({ address, moment: people.originMoment }, world.moment, people),
    }));
    const discard = () => {
      if (worlds.peek(cacheKey) === survey) worlds.delete(cacheKey);
    };
    const plan = await survey.plan;
    if (!plan.ok) discard();
    const open = async (): Promise<Answer<WorldCivilisation>> => {
      if (!plan.ok) return plan;
      const read = await plan.value.inRows();
      if (!read.ok) return read;
      return succeeded(await worldRoutes(take, world, read.value));
    };
    const routed = async () => {
      const result = await (survey.routed ??= open());
      if (!result.ok) discard();
      return result;
    };
    return succeeded({
      people, world: routed,
      town: async address => {
        const plan = await routed();
        return plan.ok ? townSurvey(plan.value, address) : plan;
      },
      sites: (spot, radiusM, most) => {
        const sites = peopleSites(spot, radiusM, most, plan);
        if (!sites.ok) discard();
        return sites;
      },
    });
  } };
}
