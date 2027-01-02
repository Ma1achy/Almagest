import { add } from '../../core/math/vec';
import { parsecM } from '../../core/physics/constants';
import { outward } from '../../universe/systems/orbits/outward';
import { places } from '../../universe/systems/orbits/orbit';
import { nextTurn } from '../../core/workers/turn';
import { succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import type { Answer } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { BodyCandidate, FindMatch, FindReading, FindRequest, FindStar, MissingFact } from '../../universe/address/find';

export async function starsFor(ask: FindRequest): Promise<Answer<readonly FindStar[]>> {
  const tree = await atPlace(ask.take, 'star-tree', { address: ask.parts.galaxy, moment: ask.moment });
  if (!tree.ok) return tree;
  return succeeded(tree.value.near(ask.centrePc, ask.radiusPc, ask.budget + 1));
}

export async function inSystems(ask: FindRequest,
  inspect: (candidate: BodyCandidate) => Answer<readonly FindMatch[]> | Promise<Answer<readonly FindMatch[]>>): Promise<Answer<FindReading>> {
  const stars = await starsFor(ask);
  if (!stars.ok) return stars;
  const matches: FindMatch[] = [], unavailable: MissingFact[] = [];
  let examined = 0;
  for (const host of stars.value.slice(0, ask.budget)) {
    await nextTurn();
    examined++;
    const age = await atPlace(ask.take, 'ages', { address: host.address, moment: ask.moment });
    if (!age.ok) { unavailable.push({ address: host.address, stage: 'system', fault: age.error }); continue; }
    const system = age.value.system?.system, parts = placeParts(host.address);
    if (!system || !parts.ok) continue;
    const positions = places(system, ask.moment), axes = outward(system);
    for (const body of system.bodies) {
      const address = placeKey({ ...parts.value, body: body.id });
      const atPc = add(host.atPc, axes(positions.get(body.id)!), 1 / parsecM);
      const hit = await inspect({ address, moment: ask.moment, body, system, atPc });
      if (hit.ok) matches.push(...hit.value);
      else if (hit.error.kind !== 'nothing-there') unavailable.push({ address, stage: 'finding', fault: hit.error });
    }
  }
  return succeeded({ matches, examined, truncated: stars.value.length > ask.budget, unavailable });
}

