import type { Vec3 } from '../../core/physics/frames/coordinates';
import { parsecM } from '../../core/physics/constants';
import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { reachRg, SHADOW_RG } from '../../kinds/cosmos/black-hole';
import { heartAddress } from '../../kinds/cosmos/black-hole/heart';
import { isPrimordial } from '../../makers/cosmos/holes/primordial';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { PlaceParts } from '../../universe/address/place-key';
import type { NebulaPlace } from '../../makers/cosmos/galaxy/physics/nebular/gives';
import type { NebulaAsk } from '../inquiry/nebula';

export interface SpacePlace { readonly atPc: Vec3; readonly radiusM: number }

export type NebulaReader = (asked: NebulaAsk) => Promise<Answer<NebulaPlace>>;

const fromFace = (take: Take): NebulaReader => ({ address, moment }) => atPlace(take, 'nebula-location', { address, moment });

export async function spacePlace(take: Take, asked: PlaceAsked, { galaxy, star, body, ground, thing }: PlaceParts, nebulaOf = fromFace(take)): Promise<Answer<SpacePlace | undefined>> {
  if (!star || ground || thing) return succeeded(undefined);
  const absent = (what: string): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what });
  if (asked.address === heartAddress(galaxy) || isPrimordial(star)) {
    const read = await atPlace(take, 'hole-records', asked);
    if (!read.ok) return read;
    const hole = read.value.holes.find(record => record.address === asked.address);
    return hole ? succeeded({ atPc: hole.atPc ?? [0, 0, 0], radiusM: (hole.disc ? reachRg(hole.disc) : SHADOW_RG) * hole.gravityRadiusM })
      : absent('black hole at this date');
  }
  if (body === 'young-cluster' || body === 'globular-cluster') {
    const tree = await atPlace(take, 'star-tree', { ...asked, address: galaxy });
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar clusters in ' + galaxy });
    const cluster = tree.value.branches.clusters.find(record => record.address === asked.address);
    return cluster ? succeeded({ atPc: cluster.atPc, radiusM: cluster.radiusPc * parsecM }) : absent(body);
  }
  if (body && /^(hii-region|planetary-nebula|supernova-remnant|wind-bubble|dark-cloud|pillars)$/.test(body)) {
    const nebula = await nebulaOf({ address: asked.address, galaxy, moment: asked.moment });
    return nebula.ok ? succeeded({ atPc: nebula.value.atPc, radiusM: nebula.value.radiusPc * parsecM }) : nebula;
  }
  return succeeded(undefined);
}
