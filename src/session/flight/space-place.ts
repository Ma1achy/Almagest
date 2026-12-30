import type { Vec3 } from '../../core/physics/frames/coordinates';
import { parsecM } from '../../core/physics/constants';
import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { reachRg, SHADOW_RG } from '../../kinds/cosmos/black-hole';
import { heartAddress } from '../../kinds/cosmos/black-hole/heart';
import { isPrimordial } from '../../makers/cosmos/holes/primordial';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { PlaceParts } from '../../universe/address/place-key';

export interface SpacePlace { readonly atPc: Vec3; readonly radiusM: number }

export async function spacePlace(take: Take, asked: PlaceAsked, { galaxy, star, body, ground, thing }: PlaceParts): Promise<Answer<SpacePlace | undefined>> {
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
    const nebulae = await atPlace(take, 'nebulae', { ...asked, address: galaxy });
    if (!nebulae.ok) return nebulae;
    const nebula = nebulae.value.children.find(record => record.address === asked.address);
    return nebula ? succeeded({ atPc: nebula.atPc, radiusM: nebula.radiusPc * parsecM }) : absent(body);
  }
  return succeeded(undefined);
}
