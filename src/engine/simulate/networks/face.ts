import { failed, succeeded, unhandled } from '../../../core/result';
import { allNetsInWorld, buildWorldInfrastructure, type WorldInfrastructure } from '../../../makers/built/networks/grow/world';
import type { Networks } from '../../../makers/built/networks/gives';
import type { SystemSpace } from '../../../makers/built/networks/grow/system';
import type { NetKindId } from '../../../makers/built/networks/types';
import type { Answer, AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { places } from '../../../universe/systems/orbits/orbit';
import { atPlace } from '../../run/fields/addressed';
import { closedLinksAt } from './changes';

async function spaceAt(take: Take, asked: PlaceAsked): Promise<Answer<SystemSpace>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for orbital networks' });
  const { galaxy, star, body: homeBodyId } = parts.value;
  const works = await atPlace(take, 'works', { ...asked, address: placeKey({ galaxy, star }) });
  if (!works.ok) return works;
  const ages = await atPlace(take, 'ages', asked);
  if (!ages.ok) return ages;
  const system = ages.value.system?.system;
  const homeAtM = system && places(system, asked.moment).get(homeBodyId);
  return homeAtM
    ? succeeded({ works: works.value, homeBodyId, homeAtM })
    : failed({ kind: 'nothing-there', address: asked.address, what: 'the home world at this date' });
}

function reading(world: WorldInfrastructure, orbitFault?: AnswerFault): Networks {
  const nets = allNetsInWorld(world);
  const solved = [
    world.worldSolvedByKind, world.system.solvedByKind, world.stars?.solvedByKind,
    ...world.regions.flatMap(region => [region.solvedByKind, ...region.towns.map(town => town.solvedByKind)]),
  ].flatMap(scope => Object.values(scope ?? {}));
  return {
    infrastructure: part => part === 'orbit' && orbitFault ? failed(orbitFault) : succeeded(world),
    nets: (kind?: NetKindId) => succeeded(kind ? nets.filter(net => net.kind === kind) : nets),
    flow: id => {
      const flow = solved.find(candidate => candidate?.net.id === id);
      return flow ? succeeded(flow) : failed({ kind: 'nothing-there', address: world.bodyAddress, what: 'flow for network ' + id });
    },
  };
}

export async function openNetworks(take: Take, { how }: UniverseAsked): Promise<Face<Networks>> {
  return { async of(asked): Promise<Answer<Networks>> {
    const peoples = await atPlace(take, 'peoples', asked);
    if (!peoples.ok) return peoples;
    const world = await peoples.value.world?.();
    if (!world) return failed({ kind: 'part-not-in-yet', what: 'dated settlement plans' });
    if (!world.ok) return world;
    const cuts = await closedLinksAt(take, asked);
    if (!cuts.ok) return cuts;
    const reachedOrbit = world.value.record.plan.steps.orbit.firstReachedYears;
    const space = reachedOrbit === null || reachedOrbit > world.value.snapshot.elapsedYears
      ? succeeded(undefined) : await spaceAt(take, asked);
    const built = buildWorldInfrastructure(world.value, how.peoples, { cutIds: cuts.value, space: space.ok ? space.value : undefined });
    if (built.ok) return succeeded(reading(built.value, space.ok ? undefined : space.error));
    const fault = built.error;
    switch (fault.kind) {
      case 'absent-on-world': return failed({ kind: 'nothing-there', address: asked.address, what: 'infrastructure' });
      case 'peoples-off': return failed({ kind: 'off', face: 'networks', giver: 'infrastructure' });
      case 'unknown-address': case 'unknown-net-kind': case 'unknown-node': case 'unknown-link': case 'invalid-action':
        return failed({ kind: 'outside-law', law: 'infrastructure', says: fault.kind });
      default: return unhandled(fault);
    }
  } };
}
