import { failed, succeeded, unhandled } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { StarPlace } from '../../../../../universe/address';
import { placeKey } from '../../../../../universe/address/place-key';
import { censusAt, eachNebula, type Bright } from '../../laws/nebulae';
import type { NebulaChildKind, NebulaChildRecord } from '../../laws/types';
import { reading } from '../reading';
import type { Family } from './families';
import type { NebulaKind, NebulaNear } from './gives';
import { brightestIn } from './sources';

function kindOf({ kind, subtype }: NebulaChildRecord): NebulaKind {
  switch (kind) {
    case 'hii-region': case 'wind-bubble': return 'ionised';
    case 'planetary-nebula': return 'planetary';
    case 'supernova-remnant': return 'remnant';
    case 'dark-cloud': return subtype === 'starless' ? 'dark' : 'cloud';
    case 'pillars': return 'cloud';
    default: return unhandled(kind);
  }
}

export const nebulaAddress = (galaxy: string, part: number, kind: NebulaChildKind, seed: number, source?: StarPlace) =>
  placeKey({ galaxy, star: source ?? [0, 3, part, 0, seed], body: kind });

export function nebulaPosition(family: Family, kind: NebulaChildKind, positionKpc: NebulaChildRecord['positionKpc'], seed: number) {
  return kind === 'planetary-nebula' ? family.atPc(positionKpc, 'star', seed)
    : family.atPc(family.frontKpc(positionKpc), 'gas', seed);
}

export type Born = Map<string, { readonly family: Family; readonly atKpc: NebulaChildRecord['positionKpc'] }>;
export function childrenOf(galaxy: string, parts: readonly Family[], born?: Born, brightOf?: ReadonlyMap<Family, Bright>): Answer<NebulaNear[]> {
  const children: NebulaNear[] = [];
  for (const family of parts) {
    const { laws, moment, part } = family;
    const bright = brightOf?.get(family), census = bright ? succeeded(bright.census) : reading(censusAt(laws, moment));
    if (!census.ok) return census;
    const regions = reading(eachNebula(laws, moment, bright ? ['hii-region', 'planetary-nebula'] : ['hii-region', 'wind-bubble', 'supernova-remnant', 'dark-cloud', 'planetary-nebula'], bright));
    if (!regions.ok) return regions;
    let front = 0, cloud = 0;
    for (const child of regions.value) {
      const { radiusPc, positionKpc, seed, ageMyr, hAlphaErgPerS, ionisingPhotonsPerS, progenitorMassMsun, oxygenOh12, densityHCm3, oIii5007ErgPerS, nIi6584ErgPerS, massMsun } = child;
      const reflects = child.kind === 'dark-cloud' && census.value?.clouds[cloud++]?.reflects;
      const region = child.kind === 'hii-region' ? census.value?.regions[front++] : undefined;
      const source = region ? brightestIn(family, census.value!.complexes[region.complex]!, region.members) : undefined;
      if (region && (!source || source.massSun !== progenitorMassMsun)) {
        return failed({ kind: 'outside-law', law: 'nebulae', says: 'Check the ionising star against the cluster census.' });
      }
      const address = nebulaAddress(galaxy, part, child.kind, seed, source?.place);
      const atPc = nebulaPosition(family, child.kind, positionKpc, seed);
      if (region) born?.set(address, { family, atKpc: positionKpc });
      children.push({
        address, atPc, radiusPc, kind: reflects ? 'reflection' : kindOf(child), form: child.kind, ageMyr, hAlphaErgPerS, ionisingPhotonsPerS, progenitorMassMsun,
        seed, massMsun, oxygenOh12, densityHCm3, oIii5007ErgPerS, nIi6584ErgPerS,
        ...region && { bornKpc: positionKpc },
        ...source && { source: { ...source, address: placeKey({ galaxy, star: source.place }) } },
      });
    }
  }
  return succeeded(children);
}
