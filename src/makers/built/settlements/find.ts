import type { Answer } from '../../../universe/address/faces';
import { succeeded } from '../../../core/result';
import { bodyMatch } from '../../../universe/address/find';
import type { FindMatch, FindRequest } from '../../../universe/address/find';

export async function findPeoples(ask: FindRequest, subject: 'people' | 'town' | 'ruin') {
  const active = await ask.take(subject === 'people' ? 'native-peoples' : 'peoples');
  if (!active.ok) return active;
  return ask.systems(async (candidate): Promise<Answer<readonly FindMatch[]>> => {
    const { body, atPc } = candidate;
    if ((body.kind !== 'planet' && body.kind !== 'moon') || body.air <= 0) return succeeded([]);
    if (subject === 'people') {
      const read = await ask.at('native-peoples', candidate);
      if (!read.ok) return read;
      const { census } = read.value;
      return succeeded(census?.alive && census.populationCount > 0 ?
        [bodyMatch(candidate, `${census.populationCount} native inhabitants, ${census.stage}.`)] : []);
    }
    const peoples = await ask.at('peoples', candidate);
    if (!peoples.ok) return peoples;
    const world = await peoples.value.world?.();
    if (!world || !world.ok) return world ?? succeeded([]);
    return succeeded(world.value.regions.flatMap(region => subject === 'town' ?
      region.settlements.sites.map(site => ({
        address: site.address, atPc, radiusM: site.urbanRadiusM, size: 'ground' as const,
        why: `${site.populationCount} inhabitants in this ${site.tier}. ${site.why}`,
      })) : region.settlements.ruins.map(ruin => ({
        address: ruin.formerSite.address, atPc, radiusM: ruin.radiusM, size: 'ground' as const, why: ruin.why,
      }))));
  });
}
